/**
 * Copyright (c) 2020-2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Alexander Rose <alexander.rose@weirdbyte.de>
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { Column, Table } from '@molstar/core/data/db';
import type { Model, Symmetry } from '@molstar/model/model/structure/model';
import { MoleculeType, BondType } from '@molstar/model/model/structure/model/types';
import { type RuntimeContext, Task } from '@molstar/core/task';
import { createModels } from './basic/parser.js';
import { BasicSchema, createBasic } from './basic/schema.js';
import { ComponentBuilder } from './common/component.js';
import { EntityBuilder } from './common/entity.js';
import type { ModelFormat } from '../format.js';
import type { CifCore_Database } from '@molstar/io/reader/cif/schema/cif-core';
import { type CifFrame, CIF } from '@molstar/io/reader/cif';
import { Spacegroup, SpacegroupCell } from '@molstar/core/math/geometry';
import { findSpacegroupEntry, SpacegroupData, operatorsForEntry, orderForEntry, type SpacegroupEntry } from '@molstar/core/math/geometry/spacegroup/tables';
import { Vec3, type Mat4 } from '@molstar/core/math/linear-algebra';
import { Cell } from '@molstar/core/math/geometry/spacegroup/cell';
import { coordinateExpressionToOperator } from '@molstar/core/math/geometry/spacegroup/common';
import { ModelSymmetry } from './property/symmetry.js';
import { IndexPairBonds } from './property/bonds/index-pair.js';
import { AtomSiteAnisotrop } from './property/anisotropic.js';
import { guessElementSymbolString } from './util.js';
import type { Trajectory } from '@molstar/model/model/structure';
import { cantorPairing } from '@molstar/core/data/util';

// Fork-only experimental compatibility policy. Exact names keep their existing precedence.
// A compact alias is admitted only if it identifies one table entry, including
// the setting and origin, and the canonical name round-trips to that entry.
let compactSpacegroups: Map<string, string> | undefined;
function resolveCompactSpacegroup(name: string): string {
  if (findSpacegroupEntry(name) || name.includes(' ')) return name;
  if (!compactSpacegroups) {
    const owners = new Map<string, SpacegroupEntry | null>();
    for (const entry of SpacegroupData) {
      for (const alias of entry.names) {
        const key = alias.replaceAll(' ', '');
        const previous = owners.get(key);
        if (previous === undefined) owners.set(key, entry);
        else if (previous !== entry) owners.set(key, null);
      }
    }
    compactSpacegroups = new Map();
    for (const [key, entry] of owners) {
      if (entry && findSpacegroupEntry(entry.names[0]) === entry) compactSpacegroups.set(key, entry.names[0]);
    }
  }
  return compactSpacegroups.get(name) ?? name;
}

function present<T>(column: Column<T>): boolean {
  return column.isDefined && column.rowCount > 0 && column.valueKind(0) === Column.ValueKind.Present;
}

function readSpacegroupName(sg: CifCore_Database['space_group']): string {
  const full = sg['name_h-m_full'];
  const alt = sg['name_h-m_alt'];
  return (present(full) ? full.value(0) : present(alt) ? alt.value(0) : '').replace('_', ' ');
}

function getSpacegroupNameOrNumber(sg: CifCore_Database['space_group']) {
  return present(sg.it_number) ? sg.it_number.value(0) : resolveCompactSpacegroup(readSpacegroupName(sg));
}

// Experimental only. Resolve known exact table settings, not arbitrary CIF groups.
const RhombohedralGroups = new Set([146, 148, 155, 160, 161, 166, 167]);
const geometryTolerance = 1e-5;
function compatibleMetric(cell: Cell, operators: readonly Mat4[]): boolean {
  const a = cell.fromFractional;
  if (!Number.isFinite(cell.volume) || cell.volume <= 0) return false;
  const g = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 3 }, (_, j) => a[4*i]*a[4*j]+a[4*i+1]*a[4*j+1]+a[4*i+2]*a[4*j+2]));
  const scale = Math.max(...g.flat().map(Math.abs));
  if (!Number.isFinite(scale) || scale <= 0) return false;
  for (const m of operators) for (let i=0;i<3;i++) for (let j=0;j<3;j++) {
    let v=0;
    for(let k=0;k<3;k++) for(let l=0;l<3;l++) v+=m[4*i+k]*g[k][l]*m[4*j+l];
    if (!Number.isFinite(v) || Math.abs(v-g[i][j]) > geometryTolerance*scale) return false;
  }
  return true;
}
function operationKey(m: Mat4): string {
  const indices = [0,1,2,4,5,6,8,9,10,12,13,14];
  return indices.map((index,i)=>{
    const value=m[index]*(i<9?1:24);
    if(!Number.isFinite(value)||Math.abs(value-Math.round(value))>1e-8) throw new Error('Unsupported symmetry coefficient');
    const n=Math.round(value);
    return i<9?n:((n%24)+24)%24;
  }).join(',');
}
function operationSet(operators: readonly Mat4[]): string {
  const keys=operators.map(operationKey);
  if(new Set(keys).size!==keys.length) throw new Error('Duplicate CIF symmetry operations');
  return keys.sort().join(';');
}
// Index by operation count first; cache signatures of trusted immutable table entries.
// This avoids rescanning and reserializing the whole table on every CIF import.
const signatureCache = new Map<SpacegroupEntry, string>();
function entrySignature(entry: SpacegroupEntry): string {
  let signature = signatureCache.get(entry);
  if (signature === undefined) {
    signature = operationSet(operatorsForEntry(entry));
    signatureCache.set(entry, signature);
  }
  return signature;
}

// Lazy reverse indexes of immutable table entries, one bucket per operation count.
// Build only for operation-only lookups; explicit Hall/number/name can prune first.
let entriesByOrder: Map<number, SpacegroupEntry[]> | undefined;
const entriesBySignature = new Map<number, Map<string, SpacegroupEntry[]>>();
function lookupOperationSet(count: number, signature: string): readonly SpacegroupEntry[] {
  if (!entriesByOrder) {
    entriesByOrder = new Map();
    for (const entry of SpacegroupData) {
      const n = orderForEntry(entry);
      const bucket = entriesByOrder.get(n);
      if (bucket) bucket.push(entry);
      else entriesByOrder.set(n, [entry]);
    }
  }
  let index = entriesBySignature.get(count);
  if (!index) {
    const bucket = entriesByOrder.get(count);
    if (!bucket) return [];
    index = new Map();
    for (const entry of bucket) {
      const key = entrySignature(entry);
      const matches = index.get(key);
      if (matches) matches.push(entry);
      else index.set(key, [entry]);
    }
    entriesBySignature.set(count, index);
  }
  return index.get(signature) ?? [];
}

function parseOperation(text: string): Mat4 {
  // Existing parser is designed for trusted table expressions and uses parseFloat.
  // Validate complete tokens before passing external input to it.
  const parts=text.replace(/\s/g,'').split(',');
  if(parts.length!==3||!parts.every(p=>/^[+-]?(?:[xyz]|\d{1,4}(?:\/[1-9]\d{0,3})?)(?:[+-](?:[xyz]|\d{1,4}(?:\/[1-9]\d{0,3})?))*$/i.test(p))) {
    throw new Error('Malformed CIF symmetry operation');
  }
  return coordinateExpressionToOperator(parts.join(','));
}
function resolveExplicitSetting(db: CifCore_Database, size: Vec3, angles: Vec3): SpacegroupEntry | undefined {
  const { space_group: sg, space_group_symop: symop }=db;
  const hall=sg.name_hall.value(0).trim().replace(/_/g,' ').replace(/\s+/g,' ');
  const operations=symop.operation_xyz;
  const hasHall=present(sg.name_hall);
  const hasOperations=operations.isDefined && operations.rowCount>0;
  const hasNumber=present(sg.it_number);
  const number=sg.it_number.value(0);
  const rawName=readSpacegroupName(sg);
  const hasName=rawName.length>0;
  const named=rawName?findSpacegroupEntry(resolveCompactSpacegroup(rawName)):undefined;
  const geometry=Cell.create(size,angles);
  let entries: SpacegroupEntry[];
  if(hasHall||hasOperations) {
    if(hasOperations && operations.rowCount>192) throw new Error('Unsupported CIF symmetry operation count');
    const provided=hasOperations?operationSet(Array.from({length:operations.rowCount},(_,i)=>{
      if(operations.valueKind(i)!==Column.ValueKind.Present) throw new Error('Missing CIF symmetry operation');
      return parseOperation(operations.value(i));
    })):undefined;
    const candidates = provided && !hasHall && !hasNumber && !hasName
      ? lookupOperationSet(operations.rowCount, provided)
      : SpacegroupData;
    entries=candidates.filter(e=>
      (!hasHall||e.hall===hall) &&
      (!hasNumber||e.itaNumber===number) &&
      (!hasName||(named!==undefined && e.itaNumber===named.itaNumber)) &&
      (!provided||(orderForEntry(e)===operations.rowCount && entrySignature(e)===provided)));
    entries=entries.filter(e=>compatibleMetric(geometry,operatorsForEntry(e)));
    if(entries.length!==1) throw new Error('Unresolved or conflicting explicit CIF symmetry');
    return entries[0];
  }
  // Restrict inference to number-only and previously unsupported compact R names.
  // Existing exact-name behavior is not changed by this experiment.
  const ita=hasNumber&&!hasName?number:!hasNumber&&rawName.startsWith('R')&&!rawName.includes(' ')?named?.itaNumber:undefined;
  if(ita===undefined||!RhombohedralGroups.has(ita)) return undefined;
  entries=SpacegroupData.filter(e=>e.itaNumber===ita && compatibleMetric(geometry,operatorsForEntry(e)));
  if(entries.length!==1) throw new Error('Ambiguous or incompatible H/R cell');
  return entries[0];
}

function getSymmetry(db: CifCore_Database): Symmetry {
  const { cell, space_group } = db;
  const size=Vec3.create(cell.length_a.value(0),cell.length_b.value(0),cell.length_c.value(0));
  const angles=Vec3.scale(Vec3(),Vec3.create(cell.angle_alpha.value(0),cell.angle_beta.value(0),cell.angle_gamma.value(0)),Math.PI/180);
  const explicit=resolveExplicitSetting(db,size,angles);
  // A shared H-M name cannot round-trip every origin choice. Carry the exact
  // selected entry through construction rather than resolving its name again.
  const spacegroup: Spacegroup = explicit
    ? {
        name: explicit.names[0],
        num: explicit.ccp4Number || explicit.itaNumber,
        basisop: explicit.basisop,
        operators: operatorsForEntry(explicit),
        cell: { ...Cell.create(size, angles, orderForEntry(explicit)), name: explicit.names[0] },
      }
    : Spacegroup.create(SpacegroupCell.create(getSpacegroupNameOrNumber(space_group), size, angles));

  return {
    spacegroup,
    assemblies: [],
    isNonStandardCrystalFrame: false,
    ncsOperators: [],
  };
}

async function getModels(db: CifCore_Database, format: CifCoreFormat, ctx: RuntimeContext) {
  const atomCount = db.atom_site._rowCount;
  const MOL = Column.ofConst('MOL', atomCount, Column.Schema.str);
  const A = Column.ofConst('A', atomCount, Column.Schema.str);
  const seq_id = Column.ofConst(1, atomCount, Column.Schema.int);

  const symmetry = getSymmetry(db);
  const m = symmetry.spacegroup.cell.fromFractional;

  const { fract_x, fract_y, fract_z } = db.atom_site;
  const x = new Float32Array(atomCount);
  const y = new Float32Array(atomCount);
  const z = new Float32Array(atomCount);
  const v = Vec3();
  for (let i = 0; i < atomCount; ++i) {
    Vec3.set(v, fract_x.value(i), fract_y.value(i), fract_z.value(i));
    Vec3.transformMat4(v, v, m);
    (x[i] = v[0]), (y[i] = v[1]), (z[i] = v[2]);
  }

  const { type_symbol, label } = db.atom_site;
  let typeSymbol: Column<string>;
  let formalCharge: Column<number>;
  if (type_symbol.isDefined) {
    const element_symbol = new Array<string>(atomCount);
    const formal_charge = new Int8Array(atomCount);
    for (let i = 0; i < atomCount; ++i) {
      const ts = type_symbol.value(i);
      const n = ts.length;
      if (ts[n - 1] === '+') {
        const c = ts.charCodeAt(n - 2);
        if (n >= 2 && c >= 49 && c <= 57) {
          element_symbol[i] = ts.substring(0, n - 2);
          formal_charge[i] = c - 48;
        } else {
          element_symbol[i] = ts.substring(0, n - 1);
          formal_charge[i] = 1;
        }
      } else if (n >= 2 && ts[n - 2] === '+') {
        element_symbol[i] = ts.substring(0, n - 2);
        formal_charge[i] = ts.charCodeAt(n - 1) - 48;
      } else if (ts[n - 1] === '-') {
        const c = ts.charCodeAt(n - 2);
        if (n >= 2 && c >= 48 && c <= 57) {
          element_symbol[i] = ts.substring(0, n - 2);
          formal_charge[i] = -(c - 48);
        } else {
          element_symbol[i] = ts.substring(0, n - 1);
          formal_charge[i] = -1;
        }
      } else if (n >= 2 && ts[n - 2] === '-') {
        element_symbol[i] = ts.substring(0, n - 2);
        formal_charge[i] = -(ts.charCodeAt(n - 1) - 48);
      } else {
        element_symbol[i] = ts;
        formal_charge[i] = 0;
      }
    }
    typeSymbol = Column.ofStringArray(element_symbol);
    formalCharge = Column.ofIntArray(formal_charge);
  } else {
    const element_symbol = new Array<string>(atomCount);
    for (let i = 0; i < atomCount; ++i) {
      // TODO can take as is if type_symbol not given?
      element_symbol[i] = guessElementSymbolString(label.value(i), '');
    }
    typeSymbol = Column.ofStringArray(element_symbol);
    formalCharge = Column.Undefined(atomCount, Column.Schema.int);
  }

  const atom_site = Table.ofPartialColumns(
    BasicSchema.atom_site,
    {
      auth_asym_id: A,
      auth_atom_id: label,
      auth_comp_id: MOL,
      auth_seq_id: seq_id,
      Cartn_x: Column.ofFloatArray(x),
      Cartn_y: Column.ofFloatArray(y),
      Cartn_z: Column.ofFloatArray(z),
      id: Column.range(0, atomCount - 1),

      label_asym_id: A,
      label_atom_id: label,
      label_comp_id: MOL,
      label_seq_id: seq_id,
      label_entity_id: Column.ofConst('1', atomCount, Column.Schema.str),

      occupancy: db.atom_site.occupancy.isDefined
        ? db.atom_site.occupancy
        : Column.ofConst(1, atomCount, Column.Schema.float),
      type_symbol: typeSymbol,
      pdbx_formal_charge: formalCharge,

      pdbx_PDB_model_num: Column.ofConst(1, atomCount, Column.Schema.int),
      B_iso_or_equiv: db.atom_site.u_iso_or_equiv,
    },
    atomCount,
  );

  const name =
    db.chemical.name_common.value(0) || db.chemical.name_systematic.value(0) || db.chemical_formula.sum.value(0);

  const entityBuilder = new EntityBuilder();
  entityBuilder.setNames([['MOL', name || 'Unknown Entity']]);
  entityBuilder.getEntityId('MOL', MoleculeType.Unknown, 'A');

  const componentBuilder = new ComponentBuilder(seq_id, db.atom_site.type_symbol);
  componentBuilder.setNames([['MOL', name || 'Unknown Molecule']]);
  componentBuilder.add('MOL', 0);

  const basic = createBasic({
    entity: entityBuilder.getEntityTable(),
    chem_comp: componentBuilder.getChemCompTable(),
    atom_site,
  });

  const models = await createModels(basic, format, ctx);

  if (models.frameCount > 0) {
    const first = models.representative;

    ModelSymmetry.Provider.set(first, symmetry);

    const bondCount = db.geom_bond._rowCount;
    if (bondCount > 0) {
      const labelIndexMap: { [label: string]: number } = {};
      const { label } = db.atom_site;
      for (let i = 0, il = label.rowCount; i < il; ++i) {
        labelIndexMap[label.value(i)] = i;
      }

      const bond_type = format.data.frame.categories.ccdc_geom_bond_type?.getField('');

      const indexA: number[] = [];
      const indexB: number[] = [];
      const order: number[] = [];
      const dist: number[] = [];
      const flag: number[] = [];

      const included = new Set<number>();
      let j = 0;

      const { atom_site_label_1, atom_site_label_2, valence, distance } = db.geom_bond;
      for (let i = 0; i < bondCount; ++i) {
        const iA = labelIndexMap[atom_site_label_1.value(i)];
        const iB = labelIndexMap[atom_site_label_2.value(i)];
        const id = iA < iB ? cantorPairing(iA, iB) : cantorPairing(iB, iA);
        if (included.has(id)) continue;
        included.add(id);

        indexA[j] = iA;
        indexB[j] = iB;
        dist[j] = distance.value(i) || -1;

        if (bond_type) {
          const t = bond_type.str(i);
          if (t === 'D') {
            order[j] = 2;
            flag[j] = BondType.Flag.Covalent;
          } else if (t === 'A') {
            order[j] = 1;
            flag[j] = BondType.Flag.Covalent | BondType.Flag.Aromatic;
          } else if (t === 'S') {
            order[j] = 1;
            flag[j] = BondType.Flag.Covalent;
          } else {
            order[j] = 1;
            flag[j] = BondType.Flag.Covalent;
          }
        } else {
          flag[j] = BondType.Flag.Covalent;
          // TODO derive order from bond length if undefined
          order[j] = valence.isDefined ? valence.value(i) : 1;
        }

        j += 1;
      }

      IndexPairBonds.Provider.set(
        first,
        IndexPairBonds.fromData({
          pairs: {
            indexA: Column.ofIntArray(indexA),
            indexB: Column.ofIntArray(indexB),
            order: Column.ofIntArray(order),
            distance: Column.ofFloatArray(dist),
            flag: Column.ofIntArray(flag),
          },
          count: atomCount,
        }),
      );
    }
  }

  return models;
}

function atomSiteAnisotropFromCifCore(model: Model) {
  if (!CifCoreFormat.is(model.sourceData)) return;
  const { atom_site, atom_site_aniso } = model.sourceData.data.db;
  const data = Table.ofPartialColumns(
    AtomSiteAnisotrop.Schema,
    {
      U: atom_site_aniso.u,
    },
    atom_site_aniso._rowCount,
  );
  const elementToAnsiotrop = AtomSiteAnisotrop.getElementToAnsiotropFromLabel(atom_site.label, atom_site_aniso.label);
  return { data, elementToAnsiotrop };
}
function atomSiteAnisotropApplicableCifCore(model: Model) {
  if (!CifCoreFormat.is(model.sourceData)) return false;
  return model.sourceData.data.db.atom_site_aniso.u.isDefined;
}
AtomSiteAnisotrop.Provider.formatRegistry.add(
  'cifCore',
  atomSiteAnisotropFromCifCore,
  atomSiteAnisotropApplicableCifCore,
);

//

export { CifCoreFormat };

type CifCoreFormat = ModelFormat<CifCoreFormat.Data>;

namespace CifCoreFormat {
  export type Data = { db: CifCore_Database; frame: CifFrame };
  export function is(x?: ModelFormat): x is CifCoreFormat {
    return x?.kind === 'cifCore';
  }

  export function fromFrame(frame: CifFrame, db?: CifCore_Database): CifCoreFormat {
    if (!db) db = CIF.schema.cifCore(frame);

    const name =
      db.database_code.depnum_ccdc_archive.value(0) ||
      db.database_code.depnum_ccdc_fiz.value(0) ||
      db.database_code.icsd.value(0) ||
      db.database_code.mdf.value(0) ||
      db.database_code.nbs.value(0) ||
      db.database_code.csd.value(0) ||
      db.database_code.cod.value(0) ||
      db._name;

    return { kind: 'cifCore', name, data: { db, frame } };
  }
}

export function trajectoryFromCifCore(frame: CifFrame): Task<Trajectory> {
  const format = CifCoreFormat.fromFrame(frame);
  return Task.create('Parse CIF Core', (ctx) => getModels(format.data.db, format, ctx));
}

## Graphics: WebGPU texture statistics

- Count allocated mip levels in the nominal byte count of ordinary WebGPU textures, including textures whose source
  mipmap flag has been cleared without releasing storage. The per-texture count agrees with the aggregate count.

// Only the unmodified, versioned PGlite runtime is static. The application
// and the sample database are requested separately under administrator RLS.
import {mkdirSync,copyFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {createRequire} from 'node:module'
const dist=dirname(createRequire(import.meta.url).resolve('@electric-sql/pglite'))
const folder=resolve('public/club-lab-0.6.3')
mkdirSync(folder,{recursive:true})
for(const file of ['initdb.wasm','pglite.wasm','pglite.data','pgcrypto.tar.gz','uuid-ossp.tar.gz','../LICENSE']){
  copyFileSync(resolve(dist,file),resolve(folder,file.split('/').pop()))
}

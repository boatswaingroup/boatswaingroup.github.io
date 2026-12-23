import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'android','www');
const requiredPages=['index.html','home-designer.html','farm-world.html','academy.html','workforce.html','farm-operations.html','construction-studio.html','property-income.html'];

await fs.rm(output,{recursive:true,force:true});
await fs.mkdir(output,{recursive:true});
for(const page of requiredPages){
  const source=path.join(root,page);
  await fs.access(source);
  await fs.copyFile(source,path.join(output,page));
}
const architecturalModel=path.join(root,'architectural-model.js');
await fs.access(architecturalModel);
await fs.copyFile(architecturalModel,path.join(output,'architectural-model.js'));
for(const directory of ['assets','docs','vendor']){
  const source=path.join(root,directory);
  try{await fs.access(source);await fs.cp(source,path.join(output,directory),{recursive:true});}
  catch(error){if(error?.code!=='ENOENT')throw error;}
}
console.log('Android web bundle created with all linked app pages, assets, documents and vendor libraries.');

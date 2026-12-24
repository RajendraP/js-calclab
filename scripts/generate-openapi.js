import { writeFile } from 'node:fs/promises';
import { dump } from 'js-yaml';
import { openapiDocument } from '../src/api/app.js';

await writeFile(
  new URL('../schema/openapi.json', import.meta.url),
  `${JSON.stringify(openapiDocument, null, 2)}\n`,
);
await writeFile(
  new URL('../schema/openapi.yaml', import.meta.url),
  dump(openapiDocument, { noRefs: true, lineWidth: 100 }),
);
console.log('Generated schema/openapi.json and schema/openapi.yaml');

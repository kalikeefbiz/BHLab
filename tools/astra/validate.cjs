const v = require('gltf-validator')
const fs = require('node:fs')
async function validate() {
  const records = {}
  for (const name of ['field.glb', 'study.glb', 'Astra.glb']) {
    const bytes = fs.readFileSync('public/astra/' + name)
    const result = await v.validateBytes(new Uint8Array(bytes), { uri: name })
    const { numErrors, numWarnings, numInfos } = result.issues
    records[name] = { size: bytes.length, numErrors, numWarnings, numInfos }
    if (numErrors || numWarnings) {
      process.exitCode = 1
      console.error(result.issues.messages.slice(0, 5))
    }
  }
  console.log(records)
  fs.writeFileSync(
    'tools/astra/glb-validation.json',
    JSON.stringify({ validator: v.version(), records }, null, 2) + '\n',
  )
}
validate()

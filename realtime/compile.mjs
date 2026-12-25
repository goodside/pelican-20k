import {spawnSync} from 'node:child_process'
import {readFileSync,mkdirSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'

export const dir = dirname(fileURLToPath(import.meta.url))
const run = (name, args) => spawnSync(name,args,{cwd:dir, encoding:'utf8', windowsHide:true})

export function compile(){
  mkdirSync(resolve(dir,'work'),{recursive:true})
  const sdk = process.platform==='win32' && run('where.exe',['emcc.bat']).stdout?.trim().split(/\r?\n/)[0]
  const clang = sdk && resolve(dirname(sdk),'../bin/clang++.exe')
  const exe = process.env.CXX || (clang && existsSync(clang) ? clang : 'clang++')
  const args = ['--target=wasm32','-Oz','-flto','-fno-math-errno','-nostdlib','-fno-exceptions',
    '-fno-rtti','-Wl,--no-entry','-Wl,--export=render','-Wl,--strip-all','-Wl,--allow-undefined',
    'synth.cpp','-o','work/synth.wasm']
  const result = run(exe,args)
  if (result.status!==0) throw result.error || Error(result.stderr)
  const bytes = readFileSync(resolve(dir,'work/synth.wasm'))
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes))
  if (imports.some(i=>!['sinf','cosf','expf','exp2f','powf','fmod','fmaxf'].includes(i.name)))
    throw Error('Unexpected import: '+JSON.stringify(imports))
  return bytes
}

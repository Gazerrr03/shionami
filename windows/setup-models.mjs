// Windows 版的 scripts/setup-models.sh。
// 语音模型包各平台相同；llama.cpp 换成官方 Windows x64 CPU 构建（可执行文件带 .exe）。
// 下载用 Windows 10+ 自带的 curl，解压用自带的 tar，「校验 → 解压 → 试跑」的流程和 bash 版一致。
//
// 默认清单（对应根目录 README「本机模型清单」）：Zipformer CTC、MeloTTS、Paraformer、
// Qwen3-TTS、GPT-SoVITS v2。不下载默认本地对话模型（Qwen3.5-4B）；
// 只有显式设置 COMPANION_SIZE=2b 时才补 2B 对话权重。
//
// 用法：
//   node windows/setup-models.mjs                    # 缺什么补什么（默认不含 Qwen 对话权重）
//   node windows/setup-models.mjs --check            # 只检查，不下载
//   node windows/setup-models.mjs --only=llama       # 只补 llama.cpp 运行时（--only=speech 只补语音）
//   set COMPANION_SIZE=2b && node windows/setup-models.mjs   # 额外下载 2B 对话权重（可选）
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  console.error('这是 Windows 用的模型安装脚本。macOS 请用 npm run models。')
  process.exit(1)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
mkdirSync('.local/speech', { recursive: true })
mkdirSync('.local/llama', { recursive: true })

const argv = process.argv.slice(2)
// --only 用来只补一类模型，省掉另一类不必要的下载。
const only = (argv.find((arg) => arg.startsWith('--only=')) || '').split('=')[1]
const checkOnly = argv.includes('--check')
// llama.cpp 的 Windows 包没有官方 SHA-256，只能解压后试跑一次确认可用。
// 版本与 macOS 版 setup-models.sh 保持同一个 build。
const LLAMA_BUILD = 'b12977'
const LLAMA_ZIP = `llama-${LLAMA_BUILD}-bin-win-cpu-x64.zip`
const LLAMA_URL = `https://github.com/ggml-org/llama.cpp/releases/download/${LLAMA_BUILD}/${LLAMA_ZIP}`
// 前两项校验值与 scripts/setup-models.sh 里的一致；Paraformer 为备用普通话识别。
const SPEECH = [
  {
    archive: 'asr-models',
    name: 'sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03',
    file: 'model.int8.onnx',
    sha: 'f3ad1814fea34c407eab0cc3df6f6b625419ac9a60d8aebd8efe772a8e85ef67',
  },
  {
    archive: 'tts-models',
    name: 'vits-melo-tts-zh_en',
    file: 'model.onnx',
    sha: 'e58351ed7149f290a54534538badd4077cdbe6fddc964b24d0bee870415d1514',
  },
  {
    archive: 'asr-models',
    name: 'sherpa-onnx-paraformer-zh-small-2024-03-09',
    file: 'model.int8.onnx',
    sha: 'da92b3db5218c5be53aad53e57d1b6e63e7fc98a0e054fbdd6dbe18e9c6b1450',
  },
]

// GPT-SoVITS v2 的 GPT、SoVITS 和 Chinese HuBERT Base（按需加载的日语朗读）。
// 未接入默认服务端，只是把权重备齐；目录与根目录 README 一致。
const SOVITS_REPO = 'lj1995/GPT-SoVITS'
const SOVITS_SCOPE_REPO = 'AI-ModelScope/GPT-SoVITS'
const SOVITS_REV = '8f8857563c040d542de108a2c18b0425abd6c9c5'
const SOVITS_DIR = '.local/speech/gpt-sovits/weights'
const SOVITS_FILES = [
  {
    path: 'gsv-v2final-pretrained/s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt',
    sha: '732f94e63b148066e24c7f9d2637f3374083e637635f07fbdb695dee20ddbe1f',
    label: 'GPT-SoVITS v2 · GPT',
  },
  {
    path: 'gsv-v2final-pretrained/s2G2333k.pth',
    sha: '924fdccaa3c574bf139c25c9759aa1ed3b3f99e19a7c529ee996c2bc17663695',
    label: 'GPT-SoVITS v2 · SoVITS',
  },
  {
    path: 'chinese-hubert-base/pytorch_model.bin',
    sha: '24164f129c66499d1346e2aa55f183250c223161ec2770c0da3d3b08cf432d3c',
    label: 'Chinese HuBERT Base',
  },
  { path: 'chinese-hubert-base/config.json', sha: null, label: 'Chinese HuBERT Base 配置' },
  {
    path: 'chinese-hubert-base/preprocessor_config.json',
    sha: null,
    label: 'Chinese HuBERT Base 预处理配置',
  },
]

// Qwen3-TTS（开发版中文朗读，含语音编解码器）。README 约定缓存在项目外的 HF 缓存里。
const QWEN_TTS_REPO = 'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit'
const QWEN_TTS_REV = '50f45ef0047cde7e84c2ef04326acb8ada2436a7'
const QWEN_TTS_DIR = join(
  homedir(),
  '.cache',
  'huggingface',
  'hub',
  'models--mlx-community--Qwen3-TTS-12Hz-0.6B-Base-8bit',
)
const QWEN_TTS_FILES = [
  { path: '.gitattributes', sha: null },
  { path: 'README.md', sha: null },
  { path: 'config.json', sha: null },
  { path: 'generation_config.json', sha: null },
  { path: 'merges.txt', sha: null },
  { path: 'model.safetensors.index.json', sha: null },
  { path: 'preprocessor_config.json', sha: null },
  { path: 'speech_tokenizer/config.json', sha: null },
  { path: 'speech_tokenizer/configuration.json', sha: null },
  { path: 'speech_tokenizer/preprocessor_config.json', sha: null },
  { path: 'tokenizer_config.json', sha: null },
  { path: 'vocab.json', sha: null },
  {
    path: 'model.safetensors',
    sha: '9488e7005cc0cf44f8804eb543668d0763bb1c649ce6f1eddc663519524b3182',
  },
  {
    path: 'speech_tokenizer/model.safetensors',
    sha: '836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258',
  },
]

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (done.error) return false
  return done.status === 0
}

function hash(file) {
  return new Promise((done, fail) => {
    const sha = createHash('sha256')
    createReadStream(file)
      .on('data', (chunk) => sha.update(chunk))
      .on('end', () => done(sha.digest('hex')))
      .on('error', fail)
  })
}

// GitHub 直连不通时依次试社区加速镜像；modelscope 不需要镜像。
function mirrors(url) {
  if (!url.startsWith('https://github.com/')) return [url]
  return [url, 'https://gh-proxy.com/' + url, 'https://ghproxy.net/' + url]
}

// Hugging Face 权重：国内 ModelScope 镜像优先，其次 hf-mirror，最后官方源。
// ModelScope 没有按提交固定版本，所以下载后仍用 SHA-256 校验内容。
function modelSources(repo, revision, path, scopeRepo = repo) {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return [
    `https://www.modelscope.cn/models/${scopeRepo}/resolve/master/${encoded}`,
    `https://hf-mirror.com/${repo}/resolve/${revision}/${encoded}`,
    `https://huggingface.co/${repo}/resolve/${revision}/${encoded}`,
  ]
}

async function download(file, url, sha, label) {
  const part = file + '.part'
  // 已经下好的文件直接复用（下载时已校验过），重跑脚本不会重复拉一遍。
  if (existsSync(file)) return
  mkdirSync(dirname(file), { recursive: true })
  console.log(`正在下载${label}…`)
  const sources = Array.isArray(url) ? url : mirrors(url)
  for (const source of sources) {
    // -C - 断点续传：上次中断的部分接着用，不用从头再来。
    if (
      !run('curl', [
        '-fL',
        '--retry',
        '3',
        '--connect-timeout',
        '15',
        '-C',
        '-',
        '--progress-bar',
        '-o',
        part,
        source,
      ])
    )
      continue
    if (!existsSync(part)) continue
    if (sha && (await hash(part)) !== sha) {
      rmSync(part, { force: true })
      console.error(`${label} 的校验值不一致，已移除并换下一个来源重试。`)
      continue
    }
    renameSync(part, file)
    return
  }
  console.error(
    `${label}下载失败。请检查网络后重试；GitHub 直连不稳时脚本会自动改走镜像，Hugging Face 资源会依次尝试 ModelScope、hf-mirror 和官方源。`,
  )
  process.exit(1)
}

const systemTar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')

// 系统的 bsdtar 既能解 .tar.bz2 也能解 .zip；Git 自带的 GNU tar 只认 tar，所以 zip 时先试系统的。
function tartools(zip) {
  return zip ? [systemTar, 'tar'] : ['tar', systemTar]
}

function extract(args, zip = false) {
  for (const tool of tartools(zip)) {
    if (tool !== 'tar' && !existsSync(tool)) continue
    if (run(tool, args)) return true
  }
  return false
}

// 读压缩包清单，用来判断官方包是平铺还是多套了一层目录。
function listing(archive) {
  for (const tool of tartools(true)) {
    if (tool !== 'tar' && !existsSync(tool)) continue
    const done = spawnSync(tool, ['-tf', archive], { encoding: 'utf8' })
    if (done.status === 0 && done.stdout) return done.stdout.split(/\r?\n/).filter(Boolean)
  }
  return []
}

async function speech() {
  for (const model of SPEECH) {
    const folder = join('.local/speech', model.name)
    if (existsSync(join(folder, model.file)) && existsSync(join(folder, 'tokens.txt'))) continue
    if (checkOnly) {
      console.log(`缺少语音模型 ${model.name}`)
      continue
    }
    const archive = join('.local', model.archive + '.tbz2')
    await download(
      archive,
      `https://github.com/k2-fsa/sherpa-onnx/releases/download/${model.archive}/${model.name}.tar.bz2`,
      model.sha,
      `语音模型 ${model.name}`,
    )
    if (!extract(['-xf', archive, '-C', '.local/speech'])) {
      console.error(`解压失败：${archive}。请安装 7-Zip 后手动解压到 .local/speech。`)
      process.exit(1)
    }
    rmSync(archive, { force: true })
  }
}

async function sovits() {
  for (const model of SOVITS_FILES) {
    const file = join(SOVITS_DIR, model.path)
    if (existsSync(file)) continue
    if (checkOnly) {
      console.log(`缺少 GPT-SoVITS v2 权重 ${model.path}`)
      continue
    }
    await download(
      file,
      modelSources(SOVITS_REPO, SOVITS_REV, model.path, SOVITS_SCOPE_REPO),
      model.sha,
      ` ${model.label}`,
    )
  }
}

async function qwenTts() {
  const snapshot = join(QWEN_TTS_DIR, 'snapshots', QWEN_TTS_REV)
  for (const model of QWEN_TTS_FILES) {
    const file = join(snapshot, model.path)
    if (existsSync(file)) continue
    if (checkOnly) {
      console.log(`缺少 Qwen3-TTS 文件 ${model.path}`)
      continue
    }
    await download(
      file,
      modelSources(QWEN_TTS_REPO, QWEN_TTS_REV, model.path),
      model.sha,
      ` Qwen3-TTS ${model.path}`,
    )
  }
  if (!checkOnly) {
    mkdirSync(join(QWEN_TTS_DIR, 'refs'), { recursive: true })
    writeFileSync(join(QWEN_TTS_DIR, 'refs', 'main'), QWEN_TTS_REV)
  }
}

async function llama() {
  const exe = '.local/llama/llama-server.exe'
  if (!existsSync(exe)) {
    if (checkOnly) console.log('缺少 .local/llama/llama-server.exe')
    else {
      const zip = join('.local', LLAMA_ZIP)
      await download(zip, LLAMA_URL, null, ` llama.cpp ${LLAMA_BUILD}（Windows x64 CPU）`)
      // 官方包有的版本平铺，有的版本多套一层目录：按清单决定是否剥掉最外层。
      const entries = listing(zip)
      if (!entries.length) {
        console.error(
          '读不到 llama.cpp 压缩包的清单，请手动解压 .local/' + LLAMA_ZIP + ' 到 .local/llama。',
        )
        process.exit(1)
      }
      const nested = entries.every((line) => /^[^/]+\//.test(line))
      const args = ['-xf', zip, '-C', '.local/llama']
      if (nested) args.push('--strip-components', '1')
      if (!extract(args, true)) {
        console.error('llama.cpp 压缩包解压失败，请安装 7-Zip 后手动解压到 .local/llama。')
        process.exit(1)
      }
      rmSync(zip, { force: true })
      if (!existsSync(exe)) {
        console.error('解压后没有找到 llama-server.exe，请手动安装 llama.cpp 后重试。')
        process.exit(1)
      }
      if (!run(exe, ['--version'], { stdio: 'ignore' })) {
        console.error('llama-server.exe 无法在本机运行，请确认是 64 位 Windows。')
        process.exit(1)
      }
      console.log(`llama.cpp ${LLAMA_BUILD} 已就绪。`)
    }
  }

  // 默认不下载本地对话权重（Qwen3.5-4B）。只有显式设置 COMPANION_SIZE=2b 时才补 2B。
  if (process.env.COMPANION_SIZE === '2b') {
    const weight = {
      file: '.local/llama/qwen.gguf',
      label: '对话权重 qwen.gguf（约 1.3 GB）',
      url: 'https://www.modelscope.cn/models/unsloth/Qwen3.5-2B-GGUF/resolve/master/Qwen3.5-2B-Q4_K_M.gguf',
      sha: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
    }
    if (!existsSync(weight.file)) {
      if (checkOnly) console.log(`缺少权重 ${weight.file}`)
      else await download(weight.file, weight.url, weight.sha, ` ${weight.label}`)
    }
  }
}

if (only !== 'llama') {
  await speech()
  await sovits()
  await qwenTts()
}
if (only !== 'speech') await llama()

const complete =
  SPEECH.every((model) => existsSync(join('.local/speech', model.name, model.file))) &&
  SOVITS_FILES.every((model) => existsSync(join(SOVITS_DIR, model.path))) &&
  QWEN_TTS_FILES.every((model) =>
    existsSync(join(QWEN_TTS_DIR, 'snapshots', QWEN_TTS_REV, model.path)),
  ) &&
  existsSync('.local/llama/llama-server.exe')

if (checkOnly) {
  console.log(complete ? '模型齐全。' : '模型还没齐，去掉 --check 再运行一次即可补全。')
  process.exit(complete ? 0 : 1)
}

if (only) {
  console.log(`已安装 --only=${only} 的部分。`)
  process.exit(0)
}

// 与 bash 版最后一步相同：预生成固定的台词和提示音资源。
if (complete) run(process.execPath, ['--experimental-strip-types', 'scripts/prepare-lines.mjs'])
console.log(complete ? '模型已就绪。' : '以上步骤已结束，但仍有缺项，请重新运行一次。')
process.exit(complete ? 0 : 1)

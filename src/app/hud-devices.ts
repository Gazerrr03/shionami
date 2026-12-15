import { request } from './conversation'
import { icons, type SheetHost } from './hud-dom'

export async function renderDevicesSheet(host: SheetHost, mode?: 'open' | 'usb' | 'close') {
  const title = '连接手机或 Quest'
  host.openTitle(title)
  host.note('正在检查连接…')
  try {
    const response = mode
      ? await request('devices', {}, undefined, { 'X-Link': mode })
      : await request('devices')
    const info = await response.json()
    if (host.tab !== title) return
    host.panel.replaceChildren()
    if (!info.enabled) {
      host.note(
        mode === 'close' ? '已关闭设备连接，旧配对码已失效。' : '现在只有这台 Mac 可以使用潮间。',
      )
      host.note(
        '开启后，同一 Wi-Fi 下的设备可以打开小屋。输入配对码后可查看、修改和清空你的对话与收藏。请只与自己的设备配对。',
      )
      host.option(icons.Smartphone, '开启局域网连接', () => void renderDevicesSheet(host, 'open'))
      host.option(icons.Glasses, '只通过 USB 连接 Quest', () => void renderDevicesSheet(host, 'usb'))
      host.note('USB 连接适合已开启开发者模式的头显，需要设置端口转发。')
    } else {
      if (info.usb) {
        host.note('仅开放本机的 5174 端口。将自己的头显用 USB 接上 Mac 并允许调试。')
        host.note(
          '有 ADB 时，在终端运行下方命令。也可用 Chrome 设备检查页，把 5174 转发到 localhost:5174。',
        )
        host.note('adb -d reverse --no-rebind tcp:5174 tcp:5174', 'code')
        host.note('然后在头显浏览器输入下方完整地址。')
      } else {
        host.note('在同一 Wi-Fi 下，用手机扫码，或在 Quest 浏览器打开下方地址。')
        const qr = (await import('qrcode-generator')).default(0, 'M')
        if (host.tab !== title) return
        qr.addData(info.address)
        qr.make()
        const image = new Image()
        image.className = 'qr'
        image.src = qr.createDataURL(5, 20)
        image.alt = '用手机扫码打开潮间'
        host.panel.append(image)
      }
      host.note(info.address, 'code')
      host.note('本次配对码', 'h3')
      host.note(info.code.slice(0, 4) + ' ' + info.code.slice(4), 'strong')
      host.note('配对后共用 Mac 上的会话和收藏。进入头显模式前，先确认麦克风权限。')
      host
        .option(icons.X, '断开所有设备并关闭连接', () => void renderDevicesSheet(host, 'close'))
        .classList.add('danger')
      if (info.usb)
        host.note(
          '关闭后可拔掉数据线。如果使用了上面的 ADB 命令，在 Mac 上运行 adb -d reverse --remove tcp:5174 可以移除这条转发。',
        )
      else {
        host.note(
          '这是 Mac 生成的自签名证书。出现证书警告时，核对地址和 SHA-256 指纹。无法确认时请取消连接。',
        )
        host.note(info.fingerprint, 'small')
      }
    }
    host.option(icons.Settings2, '返回设置', () => host.openOptions())
  } catch {
    if (host.tab !== title) return
    host.panel.replaceChildren()
    host.note(
      mode === 'usb'
        ? '没有打开 USB 端口。请检查 5174 端口是否空闲，应用是否已构建。'
        : '没有完成连接。请确认 Mac 已连上家庭 Wi-Fi、8443 端口空闲，并已构建应用。',
    )
    host.option(icons.RotateCcw, '重新检查', () => void renderDevicesSheet(host))
  }
}

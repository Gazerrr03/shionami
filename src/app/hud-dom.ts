import {
  ArrowUp,
  ArrowUpRight,
  Bell,
  BookHeart,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Compass,
  createElement,
  Disc3,
  Ear,
  Footprints,
  Glasses,
  Guitar,
  Hand,
  HandHeart,
  Heart,
  House,
  MessageCircle,
  Mic,
  MicOff,
  Monitor,
  MoonStar,
  PhoneOff,
  RotateCcw,
  ScanFace,
  Settings2,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Square,
  Star,
  Sunset,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide'
import type { IconNode } from 'lucide'
import type { Conversation } from './conversation'
import type { EventName, Place } from '../game/home'
import type { Trip } from '../game/intent'
import type { Player } from '../world/player'

export const icons = {
  ArrowUp,
  ArrowUpRight,
  Bell,
  BookHeart,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Compass,
  Disc3,
  Ear,
  Footprints,
  Glasses,
  Guitar,
  Hand,
  HandHeart,
  Heart,
  House,
  MessageCircle,
  Mic,
  MicOff,
  Monitor,
  MoonStar,
  PhoneOff,
  RotateCcw,
  ScanFace,
  Settings2,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Square,
  Star,
  Sunset,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
}

export type IconName = keyof typeof icons

export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

export const icon = (node: IconNode) =>
  createElement(node, { width: 21, height: 21, 'stroke-width': 1.7, 'aria-hidden': 'true' })

export function changeIcon(id: string, node: IconNode, label: string) {
  const button = el(id)
  button.replaceChildren(icon(node))
  button.setAttribute('aria-label', label)
  button.title = label
}

export function loadIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((node) => node.replaceChildren(icon(icons[node.dataset.icon as IconName])))
  document
    .querySelectorAll<HTMLButtonElement>('button[aria-label]')
    .forEach((node) => (node.title = node.getAttribute('aria-label')!))
}

export type Controls = {
  stroll: () => void
  recital: () => void
  resume: (id?: string) => void
  listen: () => void
  tell: () => void
  discard: () => void
  screen: import('../world/stage').Stage['screen']
  go: (p: Place, options?: Trip) => void
  day: () => void
  night: () => boolean
  mode: () => void
  startXR: () => void
  fire: (e: EventName) => void
  watch: (on: boolean) => void
  end: () => void
  wear: (file?: File) => Promise<void>
  quiet: () => boolean
  toggleQuiet: () => void
}

export type SheetHost = {
  sheet: HTMLDialogElement
  panel: HTMLElement
  readonly tab: string
  removing?: string
  readonly chat: Conversation
  readonly player: Player
  readonly controls: Controls
  openTitle(title: string): void
  close(): void
  note(text: string, tag?: string): void
  option(symbol: IconNode, label: string, fn: () => void, selected?: boolean): HTMLButtonElement
  openOptions(): void
  openJournal(): void
  openDevices(mode?: 'open' | 'usb' | 'close'): Promise<void>
}

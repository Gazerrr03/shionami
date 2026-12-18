// Minimal, explicit bridge between the pet page and the Electron shell.
import electron from 'electron'

const { contextBridge, ipcRenderer } = electron

contextBridge.exposeInMainWorld('deepseekPet', {
  platform: process.platform,
  hover: (value) => ipcRenderer.send('pet:hover', !!value),
  dragStart: () => ipcRenderer.send('pet:drag-start'),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  layout: () => ipcRenderer.invoke('pet:layout'),
  onLayout: (callback) => {
    const listener = (_event, value) => callback(value)
    ipcRenderer.on('pet:layout', listener)
    return () => ipcRenderer.removeListener('pet:layout', listener)
  },
  focus: () => ipcRenderer.send('pet:focus'),
  quit: () => ipcRenderer.send('pet:quit'),
  readConfig: () => ipcRenderer.invoke('pet:config-get'),
  speak: (text) => ipcRenderer.invoke('pet:speak', text),
  voiceInfo: () => ipcRenderer.invoke('pet:voice-info'),
  voiceStatus: () => ipcRenderer.invoke('pet:voice-status'),
  previewVoice: (payload) => ipcRenderer.invoke('pet:voice-preview', payload),
  clearVoiceCache: () => ipcRenderer.invoke('pet:voice-clear-cache'),
  openSettings: () => ipcRenderer.send('pet:open-settings'),
  closeSettings: () => ipcRenderer.send('pet:settings-close'),
  openPreview: () => ipcRenderer.send('pet:open-preview'),
  saveConfig: (patch) => ipcRenderer.send('pet:config-save', patch),
  onConfig: (callback) => {
    const listener = (_event, patch) => callback(patch)
    ipcRenderer.on('pet:config', listener)
    return () => ipcRenderer.removeListener('pet:config', listener)
  },
  onCommand: (callback) => {
    const listener = (_event, command) => callback(command)
    ipcRenderer.on('pet:command', listener)
    return () => ipcRenderer.removeListener('pet:command', listener)
  },
})

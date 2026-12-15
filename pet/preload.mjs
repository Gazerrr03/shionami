// Minimal, explicit bridge between the pet page and the Electron shell.
import electron from 'electron'

const { contextBridge, ipcRenderer } = electron

contextBridge.exposeInMainWorld('deepseekPet', {
  platform: process.platform,
  hover: (value) => ipcRenderer.send('pet:hover', !!value),
  dragStart: () => ipcRenderer.send('pet:drag-start'),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  quit: () => ipcRenderer.send('pet:quit'),
  readConfig: () => ipcRenderer.invoke('pet:config-get'),
  speak: (text) => ipcRenderer.invoke('pet:speak', text),
  voiceInfo: () => ipcRenderer.invoke('pet:voice-info'),
  setVoice: (value) => ipcRenderer.send('pet:voice', value),
  saveConfig: (patch) => ipcRenderer.send('pet:config-save', patch),
  setScale: (scale) => ipcRenderer.send('pet:scale', scale),
  setFollow: (value) => ipcRenderer.send('pet:follow', value),
  setPassThrough: (value) => ipcRenderer.send('pet:pass-through', value),
  setAlwaysOnTop: (value) => ipcRenderer.send('pet:always-on-top', value),
  onCommand: (callback) => {
    const listener = (_event, command) => callback(command)
    ipcRenderer.on('pet:command', listener)
    return () => ipcRenderer.removeListener('pet:command', listener)
  },
})

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('windowPreview', {
  list: (selectedId, selectedOwner) => ipcRenderer.invoke('eyes:list', selectedId, selectedOwner),
  authorize: (id, remember) => ipcRenderer.invoke('eyes:authorize', id, remember),
  matchTarget: (target) => ipcRenderer.invoke('eyes:match-target', target),
  saveObservationPreference: (preference) => ipcRenderer.invoke('eyes:observation-preference', preference),
  capture: (id, owner, focus, maxEdge, compareFrames) =>
    ipcRenderer.invoke('eyes:capture', id, owner, focus, maxEdge, compareFrames),
  observe: (session, id, owner, target) => ipcRenderer.invoke('eyes:observe', session, id, owner, target),
  stopObservation: (session, reason) => ipcRenderer.invoke('eyes:stop-observation', session, reason),
  onCloseRequest: (handler) => ipcRenderer.on('eyes:preview-close-request', () => handler()),
  chooseCloseAction: (choice) => ipcRenderer.invoke('eyes:preview-close-choice', choice),
  onObservation: (handler) => ipcRenderer.on('eyes:observation-change', (_event, state) => handler(state)),
  onLookStatus: (handler) => ipcRenderer.on('eyes:look-status', (_event, message) => handler(message)),
  onObservationRecord: (handler) => ipcRenderer.on('eyes:observation-record', (_event, record) => handler(record)),
})

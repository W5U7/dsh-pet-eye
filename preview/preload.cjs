const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('windowPreview', {
  list: (selectedId, selectedOwner) => ipcRenderer.invoke('eyes:list', selectedId, selectedOwner),
  authorize: (id) => ipcRenderer.invoke('eyes:authorize', id),
  bind: (id, owner) => ipcRenderer.invoke('eyes:bind', id, owner),
  cancelBinding: () => ipcRenderer.invoke('eyes:cancel-binding'),
  matchTarget: (target) => ipcRenderer.invoke('eyes:match-target', target),
  saveObservationPreference: (preference) => ipcRenderer.invoke('eyes:observation-preference', preference),
  capture: (id, owner, key, focus, maxEdge) => ipcRenderer.invoke('eyes:capture', id, owner, key, focus, maxEdge),
  observe: (session, id, owner, key) => ipcRenderer.invoke('eyes:observe', session, id, owner, key),
  stopObservation: (session, reason) => ipcRenderer.invoke('eyes:stop-observation', session, reason),
  onCloseRequest: (handler) => ipcRenderer.on('eyes:preview-close-request', () => handler()),
  chooseCloseAction: (choice) => ipcRenderer.invoke('eyes:preview-close-choice', choice),
  onTargetLost: (handler) => ipcRenderer.on('eyes:target-lost', (_event, key) => handler(key)),
  onObservation: (handler) => ipcRenderer.on('eyes:observation-change', (_event, state) => handler(state)),
  onLookStatus: (handler) => ipcRenderer.on('eyes:look-status', (_event, message) => handler(message)),
  onObservationRecord: (handler) => ipcRenderer.on('eyes:observation-record', (_event, record) => handler(record)),
})

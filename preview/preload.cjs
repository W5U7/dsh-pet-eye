const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('windowPreview', {
  list: (selectedId, selectedOwner) => ipcRenderer.invoke('eyes:list', selectedId, selectedOwner),
  authorize: (id) => ipcRenderer.invoke('eyes:authorize', id),
  capture: (id, owner, focus, maxEdge) => ipcRenderer.invoke('eyes:capture', id, owner, focus, maxEdge),
  observe: (session, id, owner) => ipcRenderer.invoke('eyes:observe', session, id, owner),
  stopObservation: (session) => ipcRenderer.invoke('eyes:stop-observation', session),
  onCloseRequest: (handler) => ipcRenderer.on('eyes:preview-close-request', () => handler()),
  chooseCloseAction: (choice) => ipcRenderer.invoke('eyes:preview-close-choice', choice),
  onObservation: (handler) => ipcRenderer.on('eyes:observation-change', (_event, state) => handler(state)),
  onLookStatus: (handler) => ipcRenderer.on('eyes:look-status', (_event, message) => handler(message)),
  onObservationRecord: (handler) => ipcRenderer.on('eyes:observation-record', (_event, record) => handler(record)),
})

const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("figmaApp", {
    hosts: {
        info: () => ipcRenderer.invoke("hosts:info"),
        apply: (hosts) => ipcRenderer.invoke("hosts:apply", hosts),
        reset: () => ipcRenderer.invoke("hosts:reset"),
        copy: (hosts) => ipcRenderer.invoke("hosts:copy", hosts),
    },
    logs: {
        recent: () => ipcRenderer.invoke("logs:recent"),
        open: () => ipcRenderer.invoke("logs:open"),
        folder: () => ipcRenderer.invoke("logs:folder"),
    },
    race: {
        start: (options) => ipcRenderer.invoke("race:start", options),
        cancel: () => ipcRenderer.invoke("race:cancel"),
        onEvent: (callback) => ipcRenderer.on("race:event", (_, event) => callback(event)),
    },
    onLogUpdate: (callback) => ipcRenderer.on("log:update", (_, data) => callback(data)),
})

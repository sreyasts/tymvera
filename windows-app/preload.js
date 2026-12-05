'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('NativeWindows', {
  request(id, method, json) {
    ipcRenderer.send('tymvera-native-request', { id, method, json });
  },
});

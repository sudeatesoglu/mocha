import { contextBridge, ipcRenderer } from 'electron';
import type { CommentShow } from '../shared/comment.ts';
import { type CommentBridge, IpcChannel } from '../shared/ipc-channels.ts';

// The comment bubble hears what to show, and tells main only where the pointer
// is and that it was clicked (least privilege).
const bridge: CommentBridge = {
  onShow: (callback) => {
    const listener = (_event: unknown, show: CommentShow) => callback(show);
    ipcRenderer.on(IpcChannel.CommentShow, listener);
    return () => ipcRenderer.removeListener(IpcChannel.CommentShow, listener);
  },
  pointer: (over) => ipcRenderer.send(IpcChannel.CommentPointer, over),
  answer: () => ipcRenderer.send(IpcChannel.CommentAnswer),
};

contextBridge.exposeInMainWorld('comment', bridge);

import { type IpcMainEvent, ipcMain } from 'electron';
import { z } from 'zod';
import { IpcChannel } from '../../shared/ipc-channels.ts';
import { type IpcLogger, isTrustedSenderUrl, senderUrl, validated } from './validate.ts';

/**
 * Accepts the comment bubble's messages: only from the bubble that is open
 * (`currentSender`), on its own page. A click carries nothing: main knows
 * which line that bubble shows.
 */
export function registerCommentHandlers(
  currentSender: () => unknown,
  handlers: { pointer(over: boolean): void; answer(): void },
  trustedUrls: readonly string[],
  logger: IpcLogger,
): void {
  const options = { isTrusted: (url: string) => isTrustedSenderUrl(url, trustedUrls), logger };

  /** Registers a listener that accepts messages from the open bubble only. */
  function fromComment(
    channel: string,
    listener: (senderUrl: string, payload: unknown) => unknown,
  ) {
    ipcMain.on(channel, (event: IpcMainEvent, payload: unknown) => {
      const expected = currentSender();
      if (expected === undefined || event.sender !== expected) {
        logger.warn(`[ipc] ${channel}: rejected sender other than the comment bubble`);
        return;
      }
      listener(senderUrl(event), payload);
    });
  }

  fromComment(
    IpcChannel.CommentPointer,
    validated(IpcChannel.CommentPointer, z.boolean(), (over) => handlers.pointer(over), options),
  );
  fromComment(
    IpcChannel.CommentAnswer,
    validated(IpcChannel.CommentAnswer, z.undefined(), () => handlers.answer(), options),
  );
}

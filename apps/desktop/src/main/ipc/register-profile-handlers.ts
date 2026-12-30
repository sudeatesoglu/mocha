import { MAX_PROFILE_VALUE_CHARS } from '@mocha/core';
import { type IpcMainInvokeEvent, ipcMain } from 'electron';
import { z } from 'zod';
import { IpcChannel } from '../../shared/ipc-channels.ts';
import type { ProfileReply, ProfileView } from '../../shared/profile.ts';
import { type IpcLogger, isTrustedSenderUrl, senderUrl, validated } from './validate.ts';

/** What the Tower's Profile view may do; main keeps the rules (ADR-0016). */
export interface ProfileAccess {
  view(): ProfileView;
  /** The user's new text for an item; checked like anything Mocha keeps, and pins the item. */
  edit(id: string, value: string): ProfileReply;
  pin(id: string, pinned: boolean): ProfileReply;
  remove(id: string): ProfileReply;
  /** Forgets the whole profile; the empty view. */
  clear(): ProfileView;
}

/** The id of an item, as `profileItemSchema` has it. */
const itemId = z.string().min(1).max(64);

/**
 * The profile's channels, for the open Tower only, on its own page. Every
 * input is checked with zod before it reaches the profile; a refused call
 * gets `undefined` and is logged, and never throws into the renderer.
 */
export function registerProfileHandlers(
  currentSender: () => unknown,
  profile: ProfileAccess,
  trustedUrls: readonly string[],
  logger: IpcLogger,
): void {
  const isTrusted = (url: string) => isTrustedSenderUrl(url, trustedUrls);
  const handle = <S extends z.ZodType, R>(
    channel: string,
    schema: S,
    run: (payload: z.infer<S>) => R,
  ) => {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, payload: unknown) => {
      const expected = currentSender();
      if (expected === undefined || event.sender !== expected) {
        logger.warn(`[ipc] ${channel}: rejected sender other than the Tower`);
        return undefined;
      }
      const result = validated(channel, schema, run, { isTrusted, logger })(
        senderUrl(event),
        payload,
      );
      return result.ok ? result.value : undefined;
    });
  };

  handle(IpcChannel.TowerProfile, z.undefined(), () => profile.view());
  handle(
    IpcChannel.TowerProfileEdit,
    // Cut to size here; `editProfileItem` checks the text itself before it is kept.
    z.strictObject({ id: itemId, value: z.string().trim().min(1).max(MAX_PROFILE_VALUE_CHARS) }),
    ({ id, value }) => profile.edit(id, value),
  );
  handle(
    IpcChannel.TowerProfilePin,
    z.strictObject({ id: itemId, pinned: z.boolean() }),
    ({ id, pinned }) => profile.pin(id, pinned),
  );
  handle(IpcChannel.TowerProfileDelete, itemId, (id) => profile.remove(id));
  handle(IpcChannel.TowerProfileClear, z.undefined(), () => profile.clear());
}

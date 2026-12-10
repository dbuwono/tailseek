export type ShareImageDeps<Ref> = {
  /** Captures the view to a temporary PNG and gives its URI. */
  capture: (ref: Ref) => Promise<string>
  isAvailable: () => Promise<boolean>
  shareFile: (uri: string) => Promise<void>
  shareText: (text: string) => Promise<void>
}

/**
 * Shares the view as an image. When the phone cannot share a file, or the capture or the file share throws, it shares
 * `fallbackText` instead. The answer says which one went out.
 */
export async function shareImageWith<Ref>(
  deps: ShareImageDeps<Ref>,
  ref: Ref,
  fallbackText: string,
): Promise<'image' | 'text'> {
  try {
    if (await deps.isAvailable()) {
      await deps.shareFile(await deps.capture(ref))
      return 'image'
    }
  } catch {}
  await deps.shareText(fallbackText)
  return 'text'
}

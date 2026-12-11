export type ShareImageDeps<Ref> = {
  capture: (ref: Ref) => Promise<string>
  isAvailable: () => Promise<boolean>
  shareFile: (uri: string) => Promise<void>
  shareText: (text: string) => Promise<void>
}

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

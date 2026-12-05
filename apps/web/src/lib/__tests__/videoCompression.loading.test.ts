const originalStorage = Object.getOwnPropertyDescriptor(navigator, 'storage');
const storage = vi.fn();
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('Worker', vi.fn());
  vi.stubGlobal('VideoEncoder', class {});
  vi.stubGlobal('VideoDecoder', class {});
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: storage } });
});
afterEach(() => {
  vi.doUnmock('../videoCompressionWorker');
  vi.resetModules();
  vi.unstubAllGlobals();
  if (originalStorage) Object.defineProperty(navigator, 'storage', originalStorage);
  else Reflect.deleteProperty(navigator, 'storage');
});
it('reports a translatable failure without allocating resources when the module cannot load', async () => {
  vi.doMock('../videoCompressionWorker', () => { throw new Error('private module URL failed to fetch'); });
  const { compressVideo } = await import('../videoCompression');
  await expect(compressVideo(new File(['video'], 'source.mp4'), '720p', {
    signal: new AbortController().signal, maxBytes: 100, onProgress: vi.fn(),
  })).rejects.toMatchObject({ message: 'videos.upload.compression.failed', cause: expect.any(Error) });
  expect(storage).not.toHaveBeenCalled();
  expect(Worker).not.toHaveBeenCalled();
});
it('keeps cancellation distinct if loading fails after the user stops', async () => {
  let rejectLoad: ((error: Error) => void) | undefined;
  vi.doMock('../videoCompressionWorker', () => new Promise((_resolve, reject) => { rejectLoad = reject; }));
  const { compressVideo } = await import('../videoCompression');
  const controller = new AbortController();
  const promise = compressVideo(new File(['video'], 'source.mp4'), '720p', {
    signal: controller.signal, maxBytes: 100, onProgress: vi.fn(),
  });
  const outcome = promise.catch(error => error);
  await vi.waitFor(() => expect(rejectLoad).toBeTypeOf('function'));
  controller.abort(); rejectLoad!(new Error('private module URL failed to fetch'));
  expect(await outcome).toMatchObject({ name: 'AbortError' });
  expect(storage).not.toHaveBeenCalled();
  expect(Worker).not.toHaveBeenCalled();
});

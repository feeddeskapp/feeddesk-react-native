import { expoMediaPicker, inferType, isAcceptedFile, MAX_ATTACHMENT_BYTES, reactNativeMediaPicker } from '../src/attachments/media-picker';

describe('media picker adapters', () => {
  test('expo adapter asks for compatible images up to the limit', async () => {
    const launchImageLibraryAsync = jest.fn().mockResolvedValue({
      canceled: false,
      assets: [
        { uri: 'file:///tmp/IMG_1.jpg', fileName: 'IMG_1.jpg', mimeType: 'image/jpeg', fileSize: 1200 },
        { uri: 'file:///tmp/b.png', mimeType: null, fileSize: null },
        { uri: 'file:///tmp/c.png' },
      ],
    });
    const picker = expoMediaPicker({ launchImageLibraryAsync }, { getDocumentAsync: jest.fn() });
    const files = await picker.pickImages(2);
    expect(launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 2, preferredAssetRepresentationMode: 'compatible' }),
    );
    expect(files).toEqual([
      { uri: 'file:///tmp/IMG_1.jpg', name: 'photo-1.jpg', type: 'image/jpeg', size: 1200 },
      { uri: 'file:///tmp/b.png', name: 'photo-2.png', type: 'image/png' },
    ]);
  });

  test('expo adapter returns nothing when cancelled', async () => {
    const picker = expoMediaPicker(
      { launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true, assets: null }) },
      { getDocumentAsync: jest.fn().mockResolvedValue({ canceled: true, assets: null }) },
    );
    expect(await picker.pickImages(5)).toEqual([]);
    expect(await picker.pickPdf()).toBeNull();
    expect(await picker.pickImages(0)).toEqual([]);
  });

  test('expo adapter picks a PDF', async () => {
    const getDocumentAsync = jest.fn().mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/fatura.pdf', name: 'fatura.pdf', mimeType: 'application/pdf', size: 2048 }],
    });
    const picker = expoMediaPicker({ launchImageLibraryAsync: jest.fn() }, { getDocumentAsync });
    expect(await picker.pickPdf()).toEqual({ uri: 'file:///cache/fatura.pdf', name: 'fatura.pdf', type: 'application/pdf', size: 2048 });
    expect(getDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/pdf', copyToCacheDirectory: true }));
  });

  test('react-native adapters map assets and treat cancel as empty', async () => {
    const launchImageLibrary = jest
      .fn()
      .mockResolvedValueOnce({ assets: [{ uri: 'file:///a.jpg', fileName: 'a.jpg', type: 'image/jpg', fileSize: 10 }, { fileName: 'x' }] })
      .mockResolvedValueOnce({ didCancel: true })
      .mockResolvedValueOnce({ errorCode: 'permission', errorMessage: 'denied' });
    const pick = jest
      .fn()
      .mockResolvedValueOnce([{ uri: 'content://docs/1', name: 'r.pdf', type: 'application/pdf', size: 99 }])
      .mockRejectedValueOnce(Object.assign(new Error('cancel'), { code: 'OPERATION_CANCELED' }))
      .mockRejectedValueOnce(new Error('boom'));
    const picker = reactNativeMediaPicker({ launchImageLibrary }, { pick, types: { pdf: 'application/pdf' } });

    expect(await picker.pickImages(3)).toEqual([{ uri: 'file:///a.jpg', name: 'photo-1.jpg', type: 'image/jpeg', size: 10 }]);
    expect(launchImageLibrary).toHaveBeenCalledWith(expect.objectContaining({ mediaType: 'photo', selectionLimit: 3, assetRepresentationMode: 'compatible' }));
    expect(await picker.pickImages(3)).toEqual([]);
    await expect(picker.pickImages(3)).rejects.toThrow('denied');

    expect(await picker.pickPdf()).toEqual({ uri: 'content://docs/1', name: 'r.pdf', type: 'application/pdf', size: 99 });
    expect(pick).toHaveBeenCalledWith({ type: ['application/pdf'], allowMultiSelection: false });
    expect(await picker.pickPdf()).toBeNull();
    await expect(picker.pickPdf()).rejects.toThrow('boom');
  });

  test('only types and sizes the API accepts pass validation', () => {
    expect(inferType('photo.HEIC', null)).toBe('application/octet-stream');
    expect(inferType('doc.pdf', '')).toBe('application/pdf');
    expect(isAcceptedFile({ uri: 'u', name: 'a.png', type: 'image/png', size: 5 })).toBe(true);
    expect(isAcceptedFile({ uri: 'u', name: 'a.pdf', type: 'application/pdf' })).toBe(true);
    expect(isAcceptedFile({ uri: 'u', name: 'a.heic', type: 'image/heic' })).toBe(false);
    expect(isAcceptedFile({ uri: 'u', name: 'a.gif', type: 'image/gif' })).toBe(false);
    expect(isAcceptedFile({ uri: 'u', name: 'big.jpg', type: 'image/jpeg', size: MAX_ATTACHMENT_BYTES + 1 })).toBe(false);
  });
});

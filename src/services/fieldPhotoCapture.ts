import { newRequestId } from "@/data/fieldCheck";
import { processFieldPhoto } from "@/services/fieldPhotos";

export type PickedPhoto = {
  photoId: string;
  localPath: string;
  width: number;
  height: number;
};

type PickerAsset = { uri: string; width?: number; height?: number };
type PickerResult = { canceled: boolean; assets?: PickerAsset[] | null };

type ImagePickerModule = {
  requestCameraPermissionsAsync: () => Promise<{ granted: boolean }>;
  launchCameraAsync: (options: Record<string, unknown>) => Promise<PickerResult>;
  launchImageLibraryAsync: (options: Record<string, unknown>) => Promise<PickerResult>;
  getPendingResultAsync: () => Promise<PickerResult | PickerResult[] | null>;
};

type ManipulatorModule = {
  manipulateAsync: (
    uri: string,
    actions: { resize: { width: number; height: number } }[],
    save: { compress: number; format: string },
  ) => Promise<{ uri: string; width: number; height: number }>;
  SaveFormat: { JPEG: string };
};

type FileModule = {
  Directory: new (...parts: unknown[]) => { exists: boolean; create: (options?: { intermediates?: boolean }) => void };
  File: new (...parts: unknown[]) => {
    exists: boolean;
    size: number;
    uri: string;
    copy: (dest: unknown) => Promise<void>;
    delete: () => void;
    bytes: () => Promise<Uint8Array>;
  };
  Paths: { document: unknown };
};

function imagePicker(): ImagePickerModule {
  return require("expo-image-picker") as ImagePickerModule;
}

function manipulator(): ManipulatorModule {
  return require("expo-image-manipulator") as ManipulatorModule;
}

function files(): FileModule {
  return require("expo-file-system") as FileModule;
}

/** Copy a processed JPEG into the app's documents so the queue survives a restart. */
export async function storeFieldPhoto(tempUri: string, photoId: string): Promise<string> {
  const { Directory, File, Paths } = files();
  const dir = new Directory(Paths.document, "field-photos");
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, `${photoId}.jpg`);
  if (dest.exists) dest.delete();
  const source = new File(tempUri);
  await source.copy(dest);
  return dest.uri;
}

export async function deleteStoredPhoto(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    const { File } = files();
    const file = new File(path);
    if (file.exists) file.delete();
  } catch {
    // The file is already gone. The queue row is what matters.
  }
}

export async function readStoredPhoto(path: string): Promise<Uint8Array | null> {
  try {
    const { File } = files();
    return await new File(path).bytes();
  } catch {
    try {
      const response = await fetch(path);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }
}

async function prepareAsset(asset: PickerAsset): Promise<PickedPhoto | null> {
  if (!asset.uri) return null;
  const width = asset.width && asset.width > 0 ? asset.width : 1200;
  const height = asset.height && asset.height > 0 ? asset.height : 1200;
  const { manipulateAsync, SaveFormat } = manipulator();
  const processed = await processFieldPhoto({
    uri: asset.uri,
    width,
    height,
    manipulate: async (uri, actions, save) => {
      const result = await manipulateAsync(uri, actions.map((action) => ({ resize: action.resize })), {
        compress: save.compress,
        format: SaveFormat.JPEG,
      });
      return { uri: result.uri, width: result.width, height: result.height };
    },
    byteSize: async (uri) => {
      try {
        return new (files().File)(uri).size ?? 0;
      } catch {
        return 0;
      }
    },
  });
  const photoId = newRequestId();
  const localPath = await storeFieldPhoto(processed.uri, photoId);
  return { photoId, localPath, width: processed.width, height: processed.height };
}

export async function pickFieldPhotos(input: {
  source: "camera" | "library";
  remaining: number;
}): Promise<{ photos: PickedPhoto[]; denied: boolean }> {
  const picker = imagePicker();
  if (input.source === "camera") {
    const permission = await picker.requestCameraPermissionsAsync();
    if (!permission.granted) return { photos: [], denied: true };
    const result = await picker.launchCameraAsync({ mediaTypes: ["images"], exif: false, quality: 1 });
    if (result.canceled || !result.assets?.length) return { photos: [], denied: false };
    const photo = await prepareAsset(result.assets[0]!);
    return { photos: photo ? [photo] : [], denied: false };
  }
  const result = await picker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    exif: false,
    quality: 1,
    allowsMultipleSelection: true,
    selectionLimit: input.remaining,
  });
  if (result.canceled || !result.assets?.length) return { photos: [], denied: false };
  const photos: PickedPhoto[] = [];
  for (const asset of result.assets.slice(0, input.remaining)) {
    const photo = await prepareAsset(asset);
    if (photo) photos.push(photo);
  }
  return { photos, denied: false };
}

/** Android can restart the app when the camera returns. Recover that photo. */
export async function recoverPendingFieldPhoto(): Promise<PickedPhoto | null> {
  try {
    const pending = await imagePicker().getPendingResultAsync();
    const result = Array.isArray(pending) ? pending[0] : pending;
    const asset = result && !result.canceled ? result.assets?.[0] : null;
    if (!asset) return null;
    return await prepareAsset(asset);
  } catch {
    return null;
  }
}

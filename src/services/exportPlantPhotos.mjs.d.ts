export const PHOTO_LONG_EDGE: number;

export function plantPhotoBucketPath(plantId: string, file: string): string;

export function spotStatus(spot: { status?: string }): string;

export function isPublicApprovedSpot(
  spot: { status?: string; private_yard?: boolean },
  yardSpotsPublishable: boolean,
): boolean;

export function resizePublicJpeg(bytes: Buffer, longEdge?: number): Promise<Buffer>;

export function exportPublicPhotos(options: {
  plants: {
    id: string;
    photos?: { file?: string }[];
    locations?: { status?: string; private_yard?: boolean }[];
  }[];
  photosDir: string;
  outDir: string;
  yardSpotsPublishable: boolean;
}): Promise<string[]>;

export function runExportPhotos(argv: string[]): Promise<void>;

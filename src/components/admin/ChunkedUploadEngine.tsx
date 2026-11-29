import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  LicenseStatus,
  Movie,
  PublicationStatus,
  SubtitleTrack,
  TaxonomyItem,
} from '../../types/lioncinema';
import { saveMovieAdmin, saveUploadJobAdmin, slugify } from '../../lib/firestoreService';

interface ChunkedUploadEngineProps {
  user: User;
  categories: TaxonomyItem[];
  genres: TaxonomyItem[];
  languages: TaxonomyItem[];
  existingMovies: Movie[];
  onSaved: (movieId: string) => void;
}

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB chunks for mobile & desktop resilience
const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.mkv', '.m3u8'];

async function computeFileFingerprint(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return `${file.name}-${file.size}`;
  }
  const headSlice = await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', headSlice);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function ChunkedUploadEngine({
  user,
  categories,
  genres,
  languages,
  existingMovies,
  onSaved,
}: ChunkedUploadEngineProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pauseRef = useRef(false);
  const cancelRef = useRef(false);

  // Upload Engine State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadState, setUploadState] = useState<
    'idle' | 'hashing' | 'uploading' | 'paused' | 'completing' | 'ready' | 'error' | 'cancelled'
  >('idle');
  const [progressPercent, setProgressPercent] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [uploadMeta, setUploadMeta] = useState<{
    jobId: string;
    uploadId: string;
    storageKey: string;
    provider: 'r2' | 's3' | 'local_vault';
    sha256: string;
    parts: Array<{ partNumber: number; etag: string }>;
    nextPart: number;
    totalParts: number;
    previewUrl?: string;
  } | null>(null);

  // Small assets
  const [posterUrl, setPosterUrl] = useState('');
  const [backdropUrl, setBackdropUrl] = useState('');
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [assetStatus, setAssetStatus] = useState<string | null>(null);

  // Movie metadata form
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Bollywood');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Drama']);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(['Hindi']);
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [director, setDirector] = useState('');
  const [castCsv, setCastCsv] = useState('');
  const [trailerUrl, setTrailerUrl] = useState('');
  const [certification, setCertification] = useState('U/A 13+');
  const [externalHlsUrl, setExternalHlsUrl] = useState('');
  const [streamingAvailable, setStreamingAvailable] = useState(true);
  const [downloadAvailable, setDownloadAvailable] = useState(false);
  const [copyrightOwner, setCopyrightOwner] = useState('');
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>('licensed');
  const [licenseStartDate, setLicenseStartDate] = useState('');
  const [licenseExpirationDate, setLicenseExpirationDate] = useState('');
  const [publicationStatus, setPublicationStatus] = useState<PublicationStatus>('draft');
  const [featured, setFeatured] = useState(false);
  const [trending, setTrending] = useState(false);

  const [savingMovie, setSavingMovie] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.name === category)) {
      setCategory(categories[0].name);
    }
  }, [categories, category]);

  const handleVideoSelected = async (file: File) => {
    setUploadError(null);
    setDuplicateWarning(null);

    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    if (!ext || !ALLOWED_VIDEO_EXTENSIONS.includes(ext)) {
      setUploadError(`Unsupported file extension (${ext || 'none'}). Allowed: MP4, WebM, MOV, MKV, M3U8.`);
      return;
    }

    if (file.size <= 0 || file.size > 15 * 1024 * 1024 * 1024) {
      setUploadError('File size must be between 1 byte and 15 GB.');
      return;
    }

    setSelectedFile(file);
    if (!title) {
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(cleanName);
      setSlug(slugify(cleanName));
    }

    setUploadState('hashing');
    const sha256 = await computeFileFingerprint(file);
    const possibleDup = existingMovies.find(
      (m) => m.title.toLowerCase() === file.name.replace(/\.[^.]+$/, '').toLowerCase()
    );
    if (possibleDup) {
      setDuplicateWarning(`Notice: A catalog title named "${possibleDup.title}" already exists.`);
    }

    setUploadState('idle');
    setProgressPercent(0);
    setUploadedBytes(0);
    setUploadMeta({
      jobId: `job_${Date.now()}`,
      uploadId: '',
      storageKey: '',
      provider: 'local_vault',
      sha256,
      parts: [],
      nextPart: 1,
      totalParts: Math.max(1, Math.ceil(file.size / CHUNK_SIZE)),
    });
  };

  const runChunkLoop = async (
    file: File,
    meta: NonNullable<typeof uploadMeta>
  ) => {
    pauseRef.current = false;
    cancelRef.current = false;
    setUploadState('uploading');
    setUploadError(null);

    let activeMeta = { ...meta };

    const abortActiveUpload = async (currentMeta: NonNullable<typeof uploadMeta>) => {
      if (currentMeta.uploadId && currentMeta.storageKey) {
        const freshToken = await user.getIdToken();
        await fetch('/api/storage/multipart/abort', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${freshToken}`,
          },
          body: JSON.stringify({
            uploadId: currentMeta.uploadId,
            storageKey: currentMeta.storageKey,
          }),
        }).catch(() => {});
        await saveUploadJobAdmin({
          id: currentMeta.jobId,
          adminUid: user.uid,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || 'video/mp4',
          sha256: currentMeta.sha256,
          storageKey: currentMeta.storageKey,
          storageProvider: currentMeta.provider,
          status: 'cancelled',
          progressPercent: 0,
        }).catch(() => {});
      }
      setUploadState('cancelled');
    };

    try {
      if (!activeMeta.uploadId) {
        const idToken = await user.getIdToken();
        const initRes = await fetch('/api/storage/multipart/initiate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            folder: 'videos',
            fileName: file.name,
            mimeType: file.type || 'video/mp4',
            fileSize: file.size,
          }),
        });
        const initData = await initRes.json();
        if (!initRes.ok) {
          throw new Error(initData.error || 'Failed to initiate multipart upload.');
        }

        activeMeta = {
          ...activeMeta,
          uploadId: initData.uploadId,
          storageKey: initData.storageKey,
          provider: initData.provider,
        };
        setUploadMeta(activeMeta);

        await saveUploadJobAdmin({
          id: activeMeta.jobId,
          adminUid: user.uid,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || 'video/mp4',
          sha256: activeMeta.sha256,
          storageKey: activeMeta.storageKey,
          storageProvider: activeMeta.provider,
          status: 'uploading',
          progressPercent: 0,
        });
      }

      for (let partNum = activeMeta.nextPart; partNum <= activeMeta.totalParts; partNum += 1) {
        if (cancelRef.current) {
          await abortActiveUpload(activeMeta);
          return;
        }

        if (pauseRef.current) {
          setUploadMeta(activeMeta);
          setUploadState('paused');
          await saveUploadJobAdmin({
            id: activeMeta.jobId,
            adminUid: user.uid,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || 'video/mp4',
            sha256: activeMeta.sha256,
            storageKey: activeMeta.storageKey,
            storageProvider: activeMeta.provider,
            status: 'paused',
            progressPercent: Math.round(((partNum - 1) / activeMeta.totalParts) * 100),
          });
          return;
        }

        const start = (partNum - 1) * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunkBlob = file.slice(start, end);

        let etag = '';
        let attempt = 0;
        let chunkSuccess = false;
        while (attempt < 3 && !chunkSuccess) {
          attempt += 1;
          try {
            const freshToken = await user.getIdToken();
            const signRes = await fetch('/api/storage/multipart/sign-part', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${freshToken}`,
              },
              body: JSON.stringify({
                uploadId: activeMeta.uploadId,
                storageKey: activeMeta.storageKey,
                partNumber: partNum,
              }),
            });
            const signData = await signRes.json();
            if (!signRes.ok) throw new Error(signData.error || 'Chunk signing failed.');

            const headers: Record<string, string> = {
              'Content-Type': 'application/octet-stream',
            };
            if (signData.mode === 'local_endpoint') {
              headers.Authorization = `Bearer ${freshToken}`;
            }

            const putRes = await fetch(signData.url, {
              method: 'PUT',
              headers,
              body: chunkBlob,
            });
            if (!putRes.ok) {
              throw new Error(`Chunk ${partNum} upload failed (${putRes.status})`);
            }
            etag = putRes.headers.get('ETag') || '';
            if (!etag && signData.mode === 'local_endpoint') {
              const json = await putRes.json();
              etag = json.etag || `part-${partNum}`;
            }
            chunkSuccess = true;
          } catch (err) {
            if (attempt >= 3) throw err;
            await new Promise((r) => setTimeout(r, 800 * attempt));
          }
        }

        const filteredParts = activeMeta.parts.filter((p) => p.partNumber !== partNum);
        activeMeta = {
          ...activeMeta,
          parts: [...filteredParts, { partNumber: partNum, etag: etag || `etag_${partNum}` }],
          nextPart: partNum + 1,
        };
        setUploadMeta(activeMeta);

        const pct = Math.round((partNum / activeMeta.totalParts) * 100);
        setProgressPercent(pct);
        setUploadedBytes(end);
      }

      setUploadState('completing');
      const completeToken = await user.getIdToken();
      const compRes = await fetch('/api/storage/multipart/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${completeToken}`,
        },
        body: JSON.stringify({
          uploadId: activeMeta.uploadId,
          storageKey: activeMeta.storageKey,
          parts: activeMeta.parts,
        }),
      });
      const compData = await compRes.json();
      if (!compRes.ok) {
        throw new Error(compData.error || 'Multipart completion failed.');
      }

      activeMeta = { ...activeMeta, previewUrl: compData.previewUrl };
      setUploadMeta(activeMeta);
      setUploadState('ready');

      await saveUploadJobAdmin({
        id: activeMeta.jobId,
        adminUid: user.uid,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'video/mp4',
        sha256: compData.sha256 || activeMeta.sha256,
        storageKey: activeMeta.storageKey,
        storageProvider: activeMeta.provider,
        status: 'ready',
        progressPercent: 100,
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Network interruption during upload. Click Resume to retry.'
      );
      setUploadState('error');
    }
  };

  const handleSmallAssetUpload = async (
    file: File,
    folder: 'posters' | 'backdrops' | 'subtitles'
  ) => {
    setAssetStatus(`Uploading ${file.name}...`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/storage/direct-asset', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': file.type || 'application/octet-stream',
          'x-asset-folder': folder,
          'x-file-name': file.name,
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Asset upload failed.');

      if (folder === 'posters') setPosterUrl(data.publicUrl);
      if (folder === 'backdrops') setBackdropUrl(data.publicUrl);
      if (folder === 'subtitles') {
        setSubtitles((prev) => [
          ...prev,
          { language: 'en', label: file.name, url: data.publicUrl },
        ]);
      }
      setAssetStatus(`Uploaded ${file.name}`);
    } catch (err) {
      setAssetStatus(err instanceof Error ? err.message : 'Asset upload error.');
    }
  };

  const toggleMulti = (list: string[], value: string, setter: (v: string[]) => void) => {
    if (list.includes(value)) {
      if (list.length > 1) setter(list.filter((x) => x !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleSaveMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    if (!title.trim() || !shortDescription.trim() || !fullDescription.trim()) {
      setSaveError('Title, short description, and full description are required.');
      return;
    }
    if (!copyrightOwner.trim()) {
      setSaveError('Copyright owner and valid license status are mandatory before saving.');
      return;
    }
    if (
      publicationStatus === 'published' &&
      !['licensed', 'public_domain', 'original'].includes(licenseStatus)
    ) {
      setSaveError('Cannot publish content without valid distribution authorization.');
      return;
    }
    if (!uploadMeta?.storageKey && !externalHlsUrl.trim()) {
      setSaveError('Upload a video file or provide an authorized HLS/MP4 stream URL.');
      return;
    }

    setSavingMovie(true);
    try {
      const movieId = await saveMovieAdmin(user.uid, user.email, {
        slug: slug || slugify(title),
        title,
        shortDescription,
        fullDescription,
        posterUrl: posterUrl || undefined,
        backdropUrl: backdropUrl || undefined,
        releaseYear: Number(releaseYear),
        durationMinutes: Number(durationMinutes),
        category,
        genres: selectedGenres,
        languages: selectedLanguages,
        director: director || undefined,
        cast: castCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        trailerUrl: trailerUrl || undefined,
        certification,
        videoSourceKey: uploadMeta?.storageKey || undefined,
        hlsStreamUrl: externalHlsUrl.trim() || undefined,
        streamingAvailable,
        downloadAvailable,
        downloadRenditions: downloadAvailable
          ? [
              {
                quality: '720p',
                fileSizeLabel: selectedFile
                  ? `${Math.max(1, Math.round(selectedFile.size / (1024 * 1024)))} MB`
                  : '1.2 GB',
                language: selectedLanguages[0] || 'Hindi',
                subtitlesIncluded: subtitles.length > 0,
                storageKey: uploadMeta?.storageKey || undefined,
                externalUrl: externalHlsUrl.trim() || undefined,
              },
            ]
          : undefined,
        subtitles: subtitles.length > 0 ? subtitles : undefined,
        copyrightOwner,
        licenseStatus,
        licenseStartDate: licenseStartDate || undefined,
        licenseExpirationDate: licenseExpirationDate || undefined,
        publicationStatus,
        featured,
        trending,
        isDemo: false,
        viewCount: 0,
        downloadCount: 0,
      });

      setSaveMessage(`Movie saved (${publicationStatus}). ID: ${movieId}`);
      onSaved(movieId);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save movie.');
    } finally {
      setSavingMovie(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-display font-bold text-white">
          Mobile & Desktop Movie Upload Engine
        </h2>
        <p className="text-xs text-[#A8A8A8]">
          Resumable chunked multipart upload for Android, iPhone, Windows, macOS, and Tablet browsers.
        </p>
      </div>

      {/* Step 1: Video File Picker & Chunked Upload Dashboard */}
      <div className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-5">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleVideoSelected(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-white/15 hover:border-[#E50914] rounded-lg p-8 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.mkv,.mov,.webm,.m3u8"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleVideoSelected(f);
            }}
          />
          <UploadCloud className="w-10 h-10 text-[#E50914] mx-auto mb-3" />
          <p className="text-sm font-semibold text-white">
            {selectedFile
              ? `${selectedFile.name} (${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)`
              : 'Tap to select video from phone/computer or drag and drop here'}
          </p>
          <p className="text-xs text-[#A8A8A8] mt-1">
            Supports MP4, MOV, WebM, MKV, HLS (.m3u8) up to 15 GB with automatic chunk retry
          </p>
        </div>

        {duplicateWarning && (
          <div className="p-3 rounded bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{duplicateWarning}</span>
          </div>
        )}

        {uploadError && (
          <div className="p-3 rounded bg-red-950/50 border border-red-500/40 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {selectedFile && uploadMeta && (
          <div className="space-y-3 bg-[#1C1C1C] border border-white/10 rounded-lg p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white font-medium">
                Status: <strong className="uppercase">{uploadState}</strong> · Provider:{' '}
                {uploadMeta.provider}
              </span>
              <span className="font-mono tabular-nums text-white">{progressPercent}%</span>
            </div>

            <div className="w-full h-2 bg-[#080808] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#E50914] transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#A8A8A8] tabular-nums">
              <span>
                {(uploadedBytes / (1024 * 1024)).toFixed(2)} /{' '}
                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Chunk{' '}
                {Math.min(uploadMeta.nextPart, uploadMeta.totalParts)} of {uploadMeta.totalParts}
              </span>

              <div className="flex items-center gap-2">
                {uploadState === 'idle' && (
                  <button
                    type="button"
                    onClick={() => runChunkLoop(selectedFile, uploadMeta)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#E50914] text-white font-semibold rounded"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Upload
                  </button>
                )}

                {uploadState === 'uploading' && (
                  <button
                    type="button"
                    onClick={() => {
                      pauseRef.current = true;
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#151515] text-white border border-white/15 rounded"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}

                {(uploadState === 'paused' || uploadState === 'error') && (
                  <button
                    type="button"
                    onClick={() => runChunkLoop(selectedFile, uploadMeta)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#E50914] text-white font-semibold rounded"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Resume / Retry
                  </button>
                )}

                {(uploadState === 'uploading' || uploadState === 'paused' || uploadState === 'error') && (
                  <button
                    type="button"
                    onClick={async () => {
                      cancelRef.current = true;
                      if (uploadState !== 'uploading') {
                        if (uploadMeta.uploadId && uploadMeta.storageKey) {
                          const freshToken = await user.getIdToken().catch(() => '');
                          if (freshToken) {
                            await fetch('/api/storage/multipart/abort', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${freshToken}`,
                              },
                              body: JSON.stringify({
                                uploadId: uploadMeta.uploadId,
                                storageKey: uploadMeta.storageKey,
                              }),
                            }).catch(() => {});
                          }
                          await saveUploadJobAdmin({
                            id: uploadMeta.jobId,
                            adminUid: user.uid,
                            fileName: selectedFile.name,
                            fileSize: selectedFile.size,
                            mimeType: selectedFile.type || 'video/mp4',
                            sha256: uploadMeta.sha256,
                            storageKey: uploadMeta.storageKey,
                            storageProvider: uploadMeta.provider,
                            status: 'cancelled',
                            progressPercent: 0,
                          }).catch(() => {});
                        }
                        setUploadState('cancelled');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#151515] text-red-400 border border-red-500/30 rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {uploadState === 'ready' && uploadMeta.previewUrl && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Upload verified ({uploadMeta.storageKey}). Preview ready below:
                </p>
                <video
                  src={uploadMeta.previewUrl}
                  controls
                  playsInline
                  className="w-full max-h-60 rounded bg-black"
                />
              </div>
            )}
          </div>
        )}

        {/* Poster, Backdrop & Subtitles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <label className="block bg-[#1C1C1C] border border-white/10 rounded-lg p-3.5 cursor-pointer hover:border-white/25">
            <span className="block text-xs font-semibold text-white mb-1">Upload Poster (3:4)</span>
            <span className="block text-[11px] text-[#A8A8A8] truncate">
              {posterUrl ? 'Poster uploaded' : 'Select JPG, PNG, WebP'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSmallAssetUpload(f, 'posters');
              }}
            />
          </label>

          <label className="block bg-[#1C1C1C] border border-white/10 rounded-lg p-3.5 cursor-pointer hover:border-white/25">
            <span className="block text-xs font-semibold text-white mb-1">Upload Backdrop (16:9)</span>
            <span className="block text-[11px] text-[#A8A8A8] truncate">
              {backdropUrl ? 'Backdrop uploaded' : 'Select JPG, PNG, WebP'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSmallAssetUpload(f, 'backdrops');
              }}
            />
          </label>

          <label className="block bg-[#1C1C1C] border border-white/10 rounded-lg p-3.5 cursor-pointer hover:border-white/25">
            <span className="block text-xs font-semibold text-white mb-1">Upload Subtitles (.vtt/.srt)</span>
            <span className="block text-[11px] text-[#A8A8A8] truncate">
              {subtitles.length > 0 ? `${subtitles.length} track(s) attached` : 'Select subtitle file'}
            </span>
            <input
              type="file"
              accept=".vtt,.srt,text/vtt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSmallAssetUpload(f, 'subtitles');
              }}
            />
          </label>
        </div>
        {assetStatus && <p className="text-xs text-[#A8A8A8]">{assetStatus}</p>}
      </div>

      {/* Step 2: Movie Metadata & Rights Form */}
      <form
        onSubmit={handleSaveMovie}
        className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-5"
      >
        <h3 className="text-base font-display font-bold text-white">
          Movie Metadata, Licensing & Publication
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Movie Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSlug(slugify(e.target.value));
              }}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">URL Slug *</label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(slugify(e.target.value))}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#A8A8A8] mb-1">Short Description *</label>
          <input
            type="text"
            required
            maxLength={400}
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-[#A8A8A8] mb-1">Full Synopsis *</label>
          <textarea
            rows={3}
            required
            value={fullDescription}
            onChange={(e) => setFullDescription(e.target.value)}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Release Year</label>
            <input
              type="number"
              min={1900}
              max={2100}
              value={releaseYear}
              onChange={(e) => setReleaseYear(Number(e.target.value))}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Duration (min)</label>
            <input
              type="number"
              min={1}
              max={1200}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Certification</label>
            <input
              type="text"
              value={certification}
              onChange={(e) => setCertification(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1.5">Genres (Multi-select)</label>
            <div className="flex flex-wrap gap-1.5">
              {genres.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => toggleMulti(selectedGenres, g.name, setSelectedGenres)}
                  className={`px-2.5 py-1 text-xs rounded ${
                    selectedGenres.includes(g.name)
                      ? 'bg-[#E50914] text-white'
                      : 'bg-[#1C1C1C] text-[#A8A8A8] border border-white/10'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1.5">Languages (Multi-select)</label>
            <div className="flex flex-wrap gap-1.5">
              {languages.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => toggleMulti(selectedLanguages, l.name, setSelectedLanguages)}
                  className={`px-2.5 py-1 text-xs rounded ${
                    selectedLanguages.includes(l.name)
                      ? 'bg-[#E50914] text-white'
                      : 'bg-[#1C1C1C] text-[#A8A8A8] border border-white/10'
                  }`}
                >
                  {l.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Director</label>
            <input
              type="text"
              value={director}
              onChange={(e) => setDirector(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Cast (comma separated)</label>
            <input
              type="text"
              value={castCsv}
              onChange={(e) => setCastCsv(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">
              Or External HLS / CDN URL (.m3u8 / .mp4)
            </label>
            <input
              type="url"
              value={externalHlsUrl}
              onChange={(e) => setExternalHlsUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
        </div>

        {/* Copyright & Licensing */}
        <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#A8A8A8] mb-1">Copyright / Rights Owner *</label>
            <input
              type="text"
              required
              value={copyrightOwner}
              onChange={(e) => setCopyrightOwner(e.target.value)}
              placeholder="Studio or Creator Name"
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">License Status</label>
            <select
              value={licenseStatus}
              onChange={(e) => setLicenseStatus(e.target.value as LicenseStatus)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            >
              <option value="licensed">Licensed Distribution</option>
              <option value="original">Original Production</option>
              <option value="public_domain">Public Domain / Open License</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">Publication State</label>
            <select
              value={publicationStatus}
              onChange={(e) => setPublicationStatus(e.target.value as PublicationStatus)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            >
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published (Live)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">License Start Date</label>
            <input
              type="date"
              value={licenseStartDate}
              onChange={(e) => setLicenseStartDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">License Expiration Date</label>
            <input
              type="date"
              value={licenseExpirationDate}
              onChange={(e) => setLicenseExpirationDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs text-white pt-1">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={streamingAvailable}
              onChange={(e) => setStreamingAvailable(e.target.checked)}
              className="accent-[#E50914]"
            />
            Enable Streaming
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={downloadAvailable}
              onChange={(e) => setDownloadAvailable(e.target.checked)}
              className="accent-[#E50914]"
            />
            Enable Authorized Downloads
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
              className="accent-[#E50914]"
            />
            Hero / Featured
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={trending}
              onChange={(e) => setTrending(e.target.checked)}
              className="accent-[#E50914]"
            />
            Trending Shelf
          </label>
        </div>

        {saveError && <p className="text-xs text-red-400">{saveError}</p>}
        {saveMessage && <p className="text-xs text-emerald-400">{saveMessage}</p>}

        <button
          type="submit"
          disabled={savingMovie}
          className="px-6 py-2.5 bg-[#E50914] hover:bg-[#c80710] disabled:opacity-50 text-white text-sm font-semibold rounded-md transition-colors"
        >
          {savingMovie ? 'Saving Movie...' : 'Save Movie to Catalog'}
        </button>
      </form>
    </div>
  );
}

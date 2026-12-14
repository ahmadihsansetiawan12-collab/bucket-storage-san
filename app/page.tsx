'use client';

import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Folder,
  FileText,
  Upload,
  FolderPlus,
  Trash2,
  Search,
  ChevronRight,
  Download,
  X,
  HardDrive,
} from 'lucide-react';

interface Bucket {
  id: string;
  name: string;
  description?: string;
}

interface FolderItem {
  id: string;
  bucket_id: string;
  name: string;
}

interface FileItem {
  id: string;
  bucket_id: string;
  folder_id: string | null;
  original_name: string;
  storage_path: string;
  public_url: string;
  extension: string;
  file_size: number;
  created_at: string;
}

const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'jpg'];

export default function BucketStorageApp() {
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [activeBucket, setActiveBucket] = useState<Bucket | null>(null);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [activeFolder, setActiveFolder] = useState<FolderItem | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [allFiles, setAllFiles] = useState<FileItem[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [showBucketModal, setShowBucketModal] = useState(false);
  const [newBucketName, setNewBucketName] = useState('');
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (activeBucket) {
      fetchBucketContents(activeBucket.id);
    }
  }, [activeBucket]);

  const fetchInitialData = async () => {
    const { data: bucketData } = await supabase
      .from('buckets')
      .select('*')
      .order('created_at', { ascending: true });

    const { data: filesData } = await supabase.from('files').select('*');

    if (bucketData) {
      setBuckets(bucketData);
      if (bucketData.length > 0 && !activeBucket) {
        setActiveBucket(bucketData[0]);
      }
    }
    if (filesData) {
      setAllFiles(filesData);
    }
  };

  const fetchBucketContents = async (bucketId: string) => {
    const { data: folderData } = await supabase
      .from('folders')
      .select('*')
      .eq('bucket_id', bucketId)
      .order('name', { ascending: true });

    const { data: fileData } = await supabase
      .from('files')
      .select('*')
      .eq('bucket_id', bucketId)
      .order('created_at', { ascending: false });

    const { data: globalFiles } = await supabase.from('files').select('*');

    setFolders(folderData || []);
    setFiles(fileData || []);
    setAllFiles(globalFiles || []);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const totalUsedBytes = allFiles.reduce((acc, f) => acc + (f.file_size || 0), 0);

  const handleCreateBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBucketName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-');
    if (!cleanName) return;

    const { data, error } = await supabase
      .from('buckets')
      .insert([{ name: cleanName }])
      .select()
      .single();

    if (error) {
      alert('Gagal membuat bucket: ' + error.message);
      return;
    }

    setNewBucketName('');
    setShowBucketModal(false);
    await fetchInitialData();
    if (data) {
      setActiveBucket(data);
      setActiveFolder(null);
    }
  };

  const handleDeleteBucket = async () => {
    if (!activeBucket) return;
    if (
      !confirm(
        `Yakin ingin menghapus "${activeBucket.name}" beserta seluruh folder dan file di dalamnya?`
      )
    )
      return;

    const bucketFiles = files.map((f) => f.storage_path);
    if (bucketFiles.length > 0) {
      await supabase.storage.from('academic-storage').remove(bucketFiles);
    }

    await supabase.from('buckets').delete().eq('id', activeBucket.id);

    const remaining = buckets.filter((b) => b.id !== activeBucket.id);
    setBuckets(remaining);
    setActiveBucket(remaining.length > 0 ? remaining[0] : null);
    setActiveFolder(null);
    fetchInitialData();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBucket || !newFolderName.trim()) return;

    const { error } = await supabase.from('folders').insert([
      {
        bucket_id: activeBucket.id,
        name: newFolderName.trim().replace(/\s+/g, '_'),
      },
    ]);

    if (error) {
      alert('Gagal membuat folder: ' + error.message);
      return;
    }

    setNewFolderName('');
    setShowFolderModal(false);
    fetchBucketContents(activeBucket.id);
  };

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !activeBucket) return;

    setIsUploading(true);
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const ext = file.name.split('.').pop()?.toLowerCase() || '';

      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        alert(
          `Format file "${file.name}" tidak diizinkan! Hanya menerima PDF, DOCX, XLSX, atau JPG.`
        );
        continue;
      }

      const folderPrefix = activeFolder ? `${activeFolder.name}/` : '';
      const uniqueName = `${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
      const storagePath = `${activeBucket.name}/${folderPrefix}${uniqueName}`;

      const { error: uploadError } = await supabase.storage
        .from('academic-storage')
        .upload(storagePath, file);

      if (uploadError) {
        alert(`Gagal upload ${file.name}: ${uploadError.message}`);
        continue;
      }

      const { data: urlData } = supabase.storage
        .from('academic-storage')
        .getPublicUrl(storagePath);

      await supabase.from('files').insert([
        {
          bucket_id: activeBucket.id,
          folder_id: activeFolder ? activeFolder.id : null,
          original_name: file.name,
          storage_path: storagePath,
          public_url: urlData.publicUrl,
          extension: ext,
          file_size: file.size,
        },
      ]);
    }

    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    fetchBucketContents(activeBucket.id);
  };

  const handleDeleteFile = async (file: FileItem) => {
    if (!confirm(`Hapus file "${file.original_name}"?`)) return;
    await supabase.storage.from('academic-storage').remove([file.storage_path]);
    await supabase.from('files').delete().eq('id', file.id);
    if (activeBucket) fetchBucketContents(activeBucket.id);
  };

  const isSearching = searchQuery.trim().length > 0;
  const displayedFiles = isSearching
    ? allFiles.filter((f) =>
        f.original_name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : files.filter((f) =>
        activeFolder ? f.folder_id === activeFolder.id : f.folder_id === null
      );

  const getBucketName = (bucketId: string) =>
    buckets.find((b) => b.id === bucketId)?.name || 'unknown';

  return (
    <div className="flex h-screen bg-[#f4f6f5] text-gray-800 font-sans">
      {/* SIDEBAR KIRI */}
      <aside className="w-64 bg-white border-r border-gray-200 flex flex-col justify-between">
        <div>
          <div className="p-4">
            <h1 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-[#11694e]" />
              Bucket Storage
            </h1>
            <button
              onClick={() => setShowBucketModal(true)}
              className="w-full bg-[#11694e] hover:bg-[#0d533d] text-white font-medium py-2.5 px-4 rounded-lg transition cursor-pointer"
            >
              Buat bucket
            </button>
          </div>

          <nav className="px-3 space-y-1 mt-2 overflow-y-auto max-h-[calc(100vh-180px)]">
            {buckets.map((bucket) => {
              const count = allFiles.filter(
                (f) => f.bucket_id === bucket.id
              ).length;
              const isSelected = activeBucket?.id === bucket.id;
              return (
                <button
                  key={bucket.id}
                  onClick={() => {
                    setActiveBucket(bucket);
                    setActiveFolder(null);
                    setSearchQuery('');
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#e6f2ee] text-[#11694e] font-semibold'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <span className="truncate">{bucket.name}</span>
                  <span className="text-xs text-gray-500">{count}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-gray-100 text-xs text-gray-500">
          Total terpakai:{' '}
          <span className="font-semibold">{formatBytes(totalUsedBytes)}</span> di{' '}
          {buckets.length} bucket
        </div>
      </aside>

      {/* PANEL UTAMA KANAN */}
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 text-base font-semibold text-[#11694e]">
            <button
              onClick={() => setActiveFolder(null)}
              className="hover:underline cursor-pointer"
            >
              {activeBucket?.name || 'Pilih Bucket'}
            </button>
            {activeFolder && (
              <>
                <ChevronRight className="w-4 h-4 text-gray-400" />
                <span className="text-gray-700">{activeFolder.name}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari nama..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#11694e] w-56"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!activeFolder && activeBucket && (
              <button
                onClick={() => setShowFolderModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-gray-300 rounded-lg hover:bg-gray-50 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                Folder baru
              </button>
            )}

            {activeBucket && (
              <>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.xlsx,.jpg"
                  ref={fileInputRef}
                  onChange={(e) => handleFileUpload(e.target.files)}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium bg-[#11694e] hover:bg-[#0d533d] text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  {isUploading ? 'Mengunggah...' : 'Unggah file'}
                </button>

                <button
                  onClick={handleDeleteBucket}
                  className="px-3 py-1.5 text-sm font-medium text-red-600 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                >
                  Hapus bucket
                </button>
              </>
            )}
          </div>
        </header>

        <div className="flex-1 p-6 overflow-y-auto space-y-5">
          {activeBucket && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFileUpload(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center text-sm cursor-pointer transition ${
                isDragging
                  ? 'border-[#11694e] bg-[#e6f2ee] text-[#11694e]'
                  : 'border-gray-300 bg-white/60 text-gray-500 hover:border-[#11694e]'
              }`}
            >
              Seret file ke sini untuk mengunggah ke{' '}
              <span className="font-semibold text-gray-700">
                {activeBucket.name}/{activeFolder ? `${activeFolder.name}/` : ''}
              </span>
              <div className="text-xs text-gray-400 mt-1">
                Format yang didukung: PDF, DOCX, XLSX, JPG
              </div>
            </div>
          )}

          {isSearching && (
            <div className="text-xs font-medium text-gray-500">
              Menampilkan {displayedFiles.length} hasil pencarian untuk &quot;{searchQuery}&quot;
            </div>
          )}

          {!isSearching && !activeFolder && folders.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {folders.map((folder) => {
                const folderFileCount = files.filter(
                  (f) => f.folder_id === folder.id
                ).length;
                return (
                  <div
                    key={folder.id}
                    onClick={() => setActiveFolder(folder)}
                    className="bg-white border border-gray-200 hover:border-[#11694e] rounded-xl p-3.5 flex items-center justify-between cursor-pointer transition shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Folder className="w-5 h-5 text-amber-500 fill-amber-500/20 shrink-0" />
                      <span className="text-sm font-medium truncate">
                        {folder.name}
                      </span>
                    </div>
                    <span className="text-xs text-gray-400 ml-2">
                      {folderFileCount}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {displayedFiles.length > 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase">
                  <tr>
                    <th className="py-3 px-4">Nama File</th>
                    {isSearching && <th className="py-3 px-4">Lokasi Bucket</th>}
                    <th className="py-3 px-4">Tipe</th>
                    <th className="py-3 px-4">Ukuran</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {displayedFiles.map((file) => (
                    <tr key={file.id} className="hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-800 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#11694e] shrink-0" />
                        <a
                          href={file.public_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline truncate max-w-xs"
                        >
                          {file.original_name}
                        </a>
                      </td>
                      {isSearching && (
                        <td className="py-3 px-4 text-xs text-gray-500">
                          {getBucketName(file.bucket_id)}
                        </td>
                      )}
                      <td className="py-3 px-4 uppercase text-xs font-semibold text-gray-500">
                        {file.extension}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500">
                        {formatBytes(file.file_size)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <a
                          href={file.public_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Unduh / Lihat"
                          className="inline-flex p-1.5 text-gray-500 hover:text-[#11694e] rounded"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        <button
                          onClick={() => handleDeleteFile(file)}
                          title="Hapus File"
                          className="inline-flex p-1.5 text-gray-500 hover:text-red-600 rounded cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            (activeFolder || folders.length === 0 || isSearching) && (
              <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
                {isSearching
                  ? 'Tidak ada file yang cocok dengan kata kunci pencarian.'
                  : 'Folder ini kosong. Unggah file atau buat folder baru.'}
              </div>
            )
          )}
        </div>
      </main>

      {showBucketModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form
            onSubmit={handleCreateBucket}
            className="bg-white rounded-xl p-6 w-96 shadow-lg space-y-4"
          >
            <h2 className="text-base font-bold">Buat Bucket Baru</h2>
            <input
              type="text"
              placeholder="contoh: bucket-keuangan"
              value={newBucketName}
              onChange={(e) => setNewBucketName(e.target.value)}
              required
              autoFocus
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#11694e]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBucketModal(false)}
                className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm bg-[#11694e] text-white rounded-lg"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {showFolderModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form
            onSubmit={handleCreateFolder}
            className="bg-white rounded-xl p-6 w-96 shadow-lg space-y-4"
          >
            <h2 className="text-base font-bold">Buat Folder Baru</h2>
            <input
              type="text"
              placeholder="contoh: Data_Mahasiswa"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              required
              autoFocus
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#11694e]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFolderModal(false)}
                className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm bg-[#11694e] text-white rounded-lg"
              >
                Buat
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

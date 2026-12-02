import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
} from 'firebase/storage';
import { auth, storage } from '../firebase';

export type StorageCategory = 'efetivo' | 'ferias' | 'dispensas' | 'escalas' | 'extras';

export interface StorageUploadResult {
  success: boolean;
  downloadUrl?: string;
  storagePath?: string;
  fileName: string;
  error?: string;
  isUnauthorized?: boolean;
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

function sanitizeStorageFileName(rawName: string): string {
  const cleaned = (rawName || 'arquivo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._\-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 100);
  return cleaned || `arquivo_${Date.now()}`;
}

export async function uploadFileToFirebaseStorage(
  file: File,
  category: StorageCategory,
  onProgress?: (percent: number) => void
): Promise<StorageUploadResult> {
  const user = auth.currentUser;
  if (!user) {
    return {
      success: false,
      fileName: file.name,
      error: 'Faça login para armazenar arquivos no Firebase Storage.',
    };
  }

  if (!user.emailVerified) {
    return {
      success: false,
      fileName: file.name,
      error: 'Confirme seu e-mail para liberar o envio de arquivos ao Firebase Storage.',
    };
  }

  if (file.size <= 0) {
    return {
      success: false,
      fileName: file.name,
      error: 'O arquivo selecionado está vazio.',
    };
  }

  if (file.size >= MAX_FILE_SIZE_BYTES) {
    return {
      success: false,
      fileName: file.name,
      error: 'Arquivo excede o limite de 25 MB permitido para armazenamento.',
    };
  }

  const safeName = sanitizeStorageFileName(file.name);
  const storagePath = `users/${user.uid}/${category}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  return new Promise<StorageUploadResult>((resolve) => {
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
      customMetadata: {
        originalName: file.name.slice(0, 120),
        category,
        uploadedBy: user.uid,
      },
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress(pct);
        }
      },
      (error: any) => {
        const code = error?.code || '';
        const isUnauthorized =
          code === 'storage/unauthorized' || code === 'storage/unauthenticated';
        const message = isUnauthorized
          ? 'Permissão negada no Firebase Storage (bucket em modo produção). Publique as regras de storage.rules no Console do Firebase.'
          : error?.message || 'Não foi possível enviar o arquivo para o Firebase Storage.';
        resolve({
          success: false,
          fileName: file.name,
          storagePath,
          isUnauthorized,
          error: message,
        });
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.(100);
          resolve({
            success: true,
            downloadUrl,
            storagePath,
            fileName: file.name,
          });
        } catch (urlErr: any) {
          resolve({
            success: false,
            fileName: file.name,
            storagePath,
            error: urlErr?.message || 'Arquivo enviado, mas falhou ao obter URL de download.',
          });
        }
      }
    );
  });
}

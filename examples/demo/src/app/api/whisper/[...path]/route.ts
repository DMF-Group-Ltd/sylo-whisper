import { whisperRoutes } from 'sylo-whisper/next';
import { whisper } from '@/whisper';

export const { GET } = whisperRoutes(whisper);

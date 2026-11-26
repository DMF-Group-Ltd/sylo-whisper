import { previewPage } from 'sylo-whisper/next';
import { whisper } from '@/whisper';

const preview = previewPage(whisper);
export default preview.Page;
export const generateMetadata = preview.generateMetadata;
export const dynamic = 'force-dynamic';

/**
 * Chrome storage helpers for dashboard state.
 * Falls back to localStorage when chrome.storage is unavailable (file:// preview).
 */
import { BG_DARK } from './theme.js';
import { syncClient, mergeSyncedIntoLocal } from './sync.js';

const STORAGE_KEY = 'linkDashboard';

const DEFAULT_SETTINGS = {
  backgroundColor: BG_DARK,
  backgroundGradient: 'auto',
  backgroundImage: '',
  backgroundMode: '',
  backgroundAnime: 'random',
  backgroundAnimePlayback: 'slideshow',
  backgroundAnimeIntervalSec: 15,
  backgroundHostedRepo: 'boreyleang/link-dashboard',
  backgroundHostedBranch: 'main',
  backgroundHostedPath: 'wallpapers',
  backgroundHostedCategory: 'all',
  backgroundHostedPlayback: 'slideshow',
  backgroundHostedIntervalSec: 15,
  tileSize: 'medium',
  showLabels: true,
  columns: 0,
  locked: true,
  groupOrder: ['Popular', 'Social', 'Entertainment', 'Shopping'],
  // Per-group accent color + optional emoji/icon, keyed by group name.
  groupMeta: {
    Popular: { color: '#FF6B35', icon: '🔥' },
    Social: { color: '#1877F2', icon: '👥' },
    Entertainment: { color: '#E50914', icon: '🎬' },
    Shopping: { color: '#FF9900', icon: '🛒' },
  },
  groupDisplay: 'grid',
  showBookmarks: false,
  showNotes: false,
  showRecent: false,
  showDescription: false,
  recentCount: 5,
  theme: 'dark',
  showFavorites: true,
  syncEnabled: true,
};

/**
 * Recommended starter links — most popular websites, shown on first run
 * and when the user resets the dashboard to defaults.
 */
const DEFAULT_SHORTCUTS = [
  // Popular
  {
    id: 'default-google',
    title: 'Google',
    url: 'https://www.google.com',
    icon: 'https://www.google.com/s2/favicons?domain=google.com&sz=128',
    color: '#4285F4',
    openIn: 'new-tab',
    group: 'Popular',
    order: 0,
    description: 'Search engine',
    showDescription: true,
  },
  {
    id: 'default-youtube',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    icon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=128',
    color: '#FF0000',
    openIn: 'new-tab',
    group: 'Popular',
    order: 1,
    description: 'Video platform',
    showDescription: true,
  },
  {
    id: 'default-gmail',
    title: 'Gmail',
    url: 'https://mail.google.com',
    icon: 'https://www.google.com/s2/favicons?domain=mail.google.com&sz=128',
    color: '#EA4335',
    openIn: 'new-tab',
    group: 'Popular',
    order: 2,
    description: 'Email by Google',
    showDescription: true,
  },
  {
    id: 'default-google-maps',
    title: 'Google Maps',
    url: 'https://maps.google.com',
    icon: 'https://www.google.com/s2/favicons?domain=maps.google.com&sz=128',
    color: '#34A853',
    openIn: 'new-tab',
    group: 'Popular',
    order: 3,
    description: 'Maps & navigation',
    showDescription: true,
  },
  {
    id: 'default-chatgpt',
    title: 'ChatGPT',
    url: 'https://chat.openai.com',
    icon: 'https://www.google.com/s2/favicons?domain=openai.com&sz=128',
    color: '#10A37F',
    openIn: 'new-tab',
    group: 'Popular',
    order: 4,
    description: 'AI assistant',
    showDescription: true,
  },
  {
    id: 'default-wikipedia',
    title: 'Wikipedia',
    url: 'https://www.wikipedia.org',
    icon: 'https://www.google.com/s2/favicons?domain=wikipedia.org&sz=128',
    color: '#000000',
    openIn: 'new-tab',
    group: 'Popular',
    order: 5,
    description: 'Free encyclopedia',
    showDescription: true,
  },
  {
    id: 'default-github',
    title: 'GitHub',
    url: 'https://github.com',
    icon: 'https://www.google.com/s2/favicons?domain=github.com&sz=128',
    color: '#24292f',
    openIn: 'new-tab',
    group: 'Popular',
    order: 6,
    description: 'Code repositories',
    showDescription: true,
  },

  // Social
  {
    id: 'default-facebook',
    title: 'Facebook',
    url: 'https://www.facebook.com',
    icon: 'https://www.google.com/s2/favicons?domain=facebook.com&sz=128',
    color: '#1877F2',
    openIn: 'new-tab',
    group: 'Social',
    order: 0,
    description: 'Social networking',
    showDescription: true,
  },
  {
    id: 'default-instagram',
    title: 'Instagram',
    url: 'https://www.instagram.com',
    icon: 'https://www.google.com/s2/favicons?domain=instagram.com&sz=128',
    color: '#E4405F',
    openIn: 'new-tab',
    group: 'Social',
    order: 1,
    description: 'Photo sharing',
    showDescription: true,
  },
  {
    id: 'default-x',
    title: 'X (Twitter)',
    url: 'https://x.com',
    icon: 'https://www.google.com/s2/favicons?domain=x.com&sz=128',
    color: '#000000',
    openIn: 'new-tab',
    group: 'Social',
    order: 2,
    description: 'Social networking',
    showDescription: true,
  },
  {
    id: 'default-tiktok',
    title: 'TikTok',
    url: 'https://www.tiktok.com',
    icon: 'https://www.google.com/s2/favicons?domain=tiktok.com&sz=128',
    color: '#000000',
    openIn: 'new-tab',
    group: 'Social',
    order: 3,
    description: 'Short videos',
    showDescription: true,
  },
  {
    id: 'default-whatsapp',
    title: 'WhatsApp',
    url: 'https://web.whatsapp.com',
    icon: 'https://www.google.com/s2/favicons?domain=whatsapp.com&sz=128',
    color: '#25D366',
    openIn: 'new-tab',
    group: 'Social',
    order: 4,
    description: 'Messaging app',
    showDescription: true,
  },
  {
    id: 'default-reddit',
    title: 'Reddit',
    url: 'https://www.reddit.com',
    icon: 'https://www.google.com/s2/favicons?domain=reddit.com&sz=128',
    color: '#FF4500',
    openIn: 'new-tab',
    group: 'Social',
    order: 5,
    description: 'News & communities',
    showDescription: true,
  },
  {
    id: 'default-linkedin',
    title: 'LinkedIn',
    url: 'https://www.linkedin.com',
    icon: 'https://www.google.com/s2/favicons?domain=linkedin.com&sz=128',
    color: '#0A66C2',
    openIn: 'new-tab',
    group: 'Social',
    order: 6,
    description: 'Professional network',
    showDescription: true,
  },

  // Entertainment
  {
    id: 'default-netflix',
    title: 'Netflix',
    url: 'https://www.netflix.com',
    icon: 'https://www.google.com/s2/favicons?domain=netflix.com&sz=128',
    color: '#E50914',
    openIn: 'new-tab',
    group: 'Entertainment',
    order: 0,
    description: 'Streaming service',
    showDescription: true,
  },
  {
    id: 'default-spotify',
    title: 'Spotify',
    url: 'https://open.spotify.com',
    icon: 'https://www.google.com/s2/favicons?domain=spotify.com&sz=128',
    color: '#1DB954',
    openIn: 'new-tab',
    group: 'Entertainment',
    order: 1,
    description: 'Music streaming',
    showDescription: true,
  },

  // Shopping
  {
    id: 'default-amazon',
    title: 'Amazon',
    url: 'https://www.amazon.com',
    icon: 'https://www.google.com/s2/favicons?domain=amazon.com&sz=128',
    color: '#FF9900',
    openIn: 'new-tab',
    group: 'Shopping',
    order: 0,
    description: 'Online marketplace',
    showDescription: true,
  },
];

/** Curated catalog of links users can add from the Store. */
const STORE_CATALOG = [
  // AI & Productivity
  { title: 'ChatGPT', url: 'https://chat.openai.com', icon: 'https://www.google.com/s2/favicons?domain=openai.com&sz=128', color: '#10A37F', group: 'AI & Productivity', description: 'AI assistant by OpenAI' },
  { title: 'Claude', url: 'https://claude.ai', icon: 'https://www.google.com/s2/favicons?domain=claude.ai&sz=128', color: '#D4A574', group: 'AI & Productivity', description: 'AI assistant by Anthropic' },
  { title: 'Google Gemini', url: 'https://gemini.google.com', icon: 'https://www.google.com/s2/favicons?domain=gemini.google.com&sz=128', color: '#1A73E8', group: 'AI & Productivity', description: 'AI by Google' },
  { title: 'DeepSeek', url: 'https://chat.deepseek.com', icon: 'https://www.google.com/s2/favicons?domain=deepseek.com&sz=128', color: '#4D6BFE', group: 'AI & Productivity', description: 'Reasoning & coding AI' },
  { title: 'Grok', url: 'https://grok.com', icon: 'https://www.google.com/s2/favicons?domain=grok.com&sz=128', color: '#000000', group: 'AI & Productivity', description: 'AI assistant by xAI' },
  { title: 'Microsoft Copilot', url: 'https://copilot.microsoft.com', icon: 'https://www.google.com/s2/favicons?domain=microsoft.com&sz=128', color: '#7B68EE', group: 'AI & Productivity', description: 'AI by Microsoft' },
  { title: 'Perplexity AI', url: 'https://perplexity.ai', icon: 'https://www.google.com/s2/favicons?domain=perplexity.ai&sz=128', color: '#20B2AA', group: 'AI & Productivity', description: 'AI-powered search' },
  { title: 'NotebookLM', url: 'https://notebooklm.google.com', icon: 'https://www.google.com/s2/favicons?domain=notebooklm.google.com&sz=128', color: '#4285F4', group: 'AI & Productivity', description: 'AI research & audio notes' },
  { title: 'Google AI Studio', url: 'https://aistudio.google.com', icon: 'https://www.google.com/s2/favicons?domain=aistudio.google.com&sz=128', color: '#1A73E8', group: 'AI & Productivity', description: 'Gemini AI playground' },
  { title: 'Mistral Le Chat', url: 'https://chat.mistral.ai', icon: 'https://www.google.com/s2/favicons?domain=mistral.ai&sz=128', color: '#FA520F', group: 'AI & Productivity', description: 'AI chat by Mistral' },
  { title: 'Poe', url: 'https://poe.com', icon: 'https://www.google.com/s2/favicons?domain=poe.com&sz=128', color: '#5E5CE6', group: 'AI & Productivity', description: 'Multi-model AI chat' },
  { title: 'Meta AI', url: 'https://www.meta.ai', icon: 'https://www.google.com/s2/favicons?domain=meta.ai&sz=128', color: '#0668E1', group: 'AI & Productivity', description: 'AI assistant by Meta' },
  { title: 'Hugging Face', url: 'https://huggingface.co', icon: 'https://www.google.com/s2/favicons?domain=huggingface.co&sz=128', color: '#FFD21E', group: 'AI & Productivity', description: 'Open AI models & Spaces' },
  { title: 'Midjourney', url: 'https://www.midjourney.com', icon: 'https://www.google.com/s2/favicons?domain=midjourney.com&sz=128', color: '#111827', group: 'AI & Productivity', description: 'AI image generation' },
  { title: 'Runway', url: 'https://runwayml.com', icon: 'https://www.google.com/s2/favicons?domain=runwayml.com&sz=128', color: '#000000', group: 'AI & Productivity', description: 'AI video generation' },
  { title: 'Suno', url: 'https://suno.com', icon: 'https://www.google.com/s2/favicons?domain=suno.com&sz=128', color: '#FF4E45', group: 'AI & Productivity', description: 'AI music & song creator' },
  { title: 'ElevenLabs', url: 'https://elevenlabs.io', icon: 'https://www.google.com/s2/favicons?domain=elevenlabs.io&sz=128', color: '#111111', group: 'AI & Productivity', description: 'AI voice & speech studio' },
  { title: 'Gamma', url: 'https://gamma.app', icon: 'https://www.google.com/s2/favicons?domain=gamma.app&sz=128', color: '#6366F1', group: 'AI & Productivity', description: 'AI presentations & docs' },
  { title: 'Krea AI', url: 'https://www.krea.ai', icon: 'https://www.google.com/s2/favicons?domain=krea.ai&sz=128', color: '#000000', group: 'AI & Productivity', description: 'Real-time AI image & video' },
  { title: 'Character.AI', url: 'https://character.ai', icon: 'https://www.google.com/s2/favicons?domain=character.ai&sz=128', color: '#2B2D42', group: 'AI & Productivity', description: 'AI character chat' },
  { title: 'DeepL', url: 'https://www.deepl.com', icon: 'https://www.google.com/s2/favicons?domain=deepl.com&sz=128', color: '#0F2B46', group: 'AI & Productivity', description: 'AI language translator' },
  { title: 'Notion', url: 'https://notion.so', icon: 'https://www.google.com/s2/favicons?domain=notion.so&sz=128', color: '#000000', group: 'AI & Productivity', description: 'All-in-one workspace' },
  { title: 'Linear', url: 'https://linear.app', icon: 'https://www.google.com/s2/favicons?domain=linear.app&sz=128', color: '#5E6AD2', group: 'AI & Productivity', description: 'Issue & product tracking' },
  { title: 'Raycast', url: 'https://www.raycast.com', icon: 'https://www.google.com/s2/favicons?domain=raycast.com&sz=128', color: '#FF6363', group: 'AI & Productivity', description: 'AI productivity launcher' },
  { title: 'Trello', url: 'https://trello.com', icon: 'https://www.google.com/s2/favicons?domain=trello.com&sz=128', color: '#0079BF', group: 'AI & Productivity', description: 'Kanban boards' },
  { title: 'Jira', url: 'https://atlassian.net', icon: 'https://www.google.com/s2/favicons?domain=atlassian.com&sz=128', color: '#0052CC', group: 'AI & Productivity', description: 'Project tracking' },
  { title: 'Asana', url: 'https://asana.com', icon: 'https://www.google.com/s2/favicons?domain=asana.com&sz=128', color: '#F06A6A', group: 'AI & Productivity', description: 'Task management' },
  { title: 'ClickUp', url: 'https://clickup.com', icon: 'https://www.google.com/s2/favicons?domain=clickup.com&sz=128', color: '#7B68EE', group: 'AI & Productivity', description: 'Project management' },
  { title: 'Monday.com', url: 'https://monday.com', icon: 'https://www.google.com/s2/favicons?domain=monday.com&sz=128', color: '#FF3D57', group: 'AI & Productivity', description: 'Work management' },

  // Email & Office
  { title: 'Gmail', url: 'https://mail.google.com', icon: 'https://www.google.com/s2/favicons?domain=mail.google.com&sz=128', color: '#EA4335', group: 'Email & Office', description: 'Email by Google' },
  { title: 'Outlook', url: 'https://outlook.live.com', icon: 'https://www.google.com/s2/favicons?domain=outlook.live.com&sz=128', color: '#0078D4', group: 'Email & Office', description: 'Email by Microsoft' },
  { title: 'Yahoo Mail', url: 'https://mail.yahoo.com', icon: 'https://www.google.com/s2/favicons?domain=mail.yahoo.com&sz=128', color: '#6001D2', group: 'Email & Office', description: 'Email by Yahoo' },
  { title: 'Proton Mail', url: 'https://mail.proton.me', icon: 'https://www.google.com/s2/favicons?domain=proton.me&sz=128', color: '#6D4AFF', group: 'Email & Office', description: 'Encrypted email' },
  { title: 'Google Drive', url: 'https://drive.google.com', icon: 'https://www.google.com/s2/favicons?domain=drive.google.com&sz=128', color: '#0F9D58', group: 'Email & Office', description: 'Cloud storage' },
  { title: 'Google Docs', url: 'https://docs.google.com', icon: 'https://www.google.com/s2/favicons?domain=docs.google.com&sz=128', color: '#4285F4', group: 'Email & Office', description: 'Documents' },
  { title: 'Google Sheets', url: 'https://sheets.google.com', icon: 'https://www.google.com/s2/favicons?domain=sheets.google.com&sz=128', color: '#0F9D58', group: 'Email & Office', description: 'Spreadsheets' },
  { title: 'Google Calendar', url: 'https://calendar.google.com', icon: 'https://www.google.com/s2/favicons?domain=calendar.google.com&sz=128', color: '#4285F4', group: 'Email & Office', description: 'Calendar & scheduling' },
  { title: 'Google Translate', url: 'https://translate.google.com', icon: 'https://www.google.com/s2/favicons?domain=translate.google.com&sz=128', color: '#4285F4', group: 'Email & Office', description: 'Language translation' },
  { title: 'Airtable', url: 'https://airtable.com', icon: 'https://www.google.com/s2/favicons?domain=airtable.com&sz=128', color: '#18BFFF', group: 'Email & Office', description: 'Connected apps & tables' },
  { title: 'Microsoft 365', url: 'https://microsoft365.com', icon: 'https://www.google.com/s2/favicons?domain=microsoft365.com&sz=128', color: '#D83B01', group: 'Email & Office', description: 'Office suite' },
  { title: 'Dropbox', url: 'https://dropbox.com', icon: 'https://www.google.com/s2/favicons?domain=dropbox.com&sz=128', color: '#0061FF', group: 'Email & Office', description: 'Cloud storage' },
  { title: 'OneDrive', url: 'https://onedrive.live.com', icon: 'https://www.google.com/s2/favicons?domain=onedrive.live.com&sz=128', color: '#0078D4', group: 'Email & Office', description: 'Cloud storage by Microsoft' },

  // Communication
  { title: 'Telegram', url: 'https://web.telegram.org', icon: 'https://www.google.com/s2/favicons?domain=telegram.org&sz=128', color: '#26A5E4', group: 'Communication', description: 'Messaging app' },
  { title: 'WhatsApp Web', url: 'https://web.whatsapp.com', icon: 'https://www.google.com/s2/favicons?domain=whatsapp.com&sz=128', color: '#25D366', group: 'Communication', description: 'Messaging app' },
  { title: 'Discord', url: 'https://discord.com', icon: 'https://www.google.com/s2/favicons?domain=discord.com&sz=128', color: '#5865F2', group: 'Communication', description: 'Voice & text chat' },
  { title: 'Slack', url: 'https://slack.com', icon: 'https://www.google.com/s2/favicons?domain=slack.com&sz=128', color: '#4A154B', group: 'Communication', description: 'Team communication' },
  { title: 'Microsoft Teams', url: 'https://teams.microsoft.com', icon: 'https://www.google.com/s2/favicons?domain=teams.microsoft.com&sz=128', color: '#6264A7', group: 'Communication', description: 'Team collaboration' },
  { title: 'Zoom', url: 'https://zoom.us', icon: 'https://www.google.com/s2/favicons?domain=zoom.us&sz=128', color: '#2D8CFF', group: 'Communication', description: 'Video conferencing' },
  { title: 'Google Meet', url: 'https://meet.google.com', icon: 'https://www.google.com/s2/favicons?domain=meet.google.com&sz=128', color: '#00897B', group: 'Communication', description: 'Video conferencing' },
  { title: 'Loom', url: 'https://www.loom.com', icon: 'https://www.google.com/s2/favicons?domain=loom.com&sz=128', color: '#625DF5', group: 'Communication', description: 'Async video messaging' },
  { title: 'Calendly', url: 'https://calendly.com', icon: 'https://www.google.com/s2/favicons?domain=calendly.com&sz=128', color: '#006BFF', group: 'Communication', description: 'Meeting scheduling' },
  { title: 'Skype', url: 'https://web.skype.com', icon: 'https://www.google.com/s2/favicons?domain=skype.com&sz=128', color: '#00AFF0', group: 'Communication', description: 'Video & voice chat' },

  // Source Code
  { title: 'GitHub', url: 'https://github.com', icon: 'https://www.google.com/s2/favicons?domain=github.com&sz=128', color: '#24292f', group: 'Source Code', description: 'Code repositories' },
  { title: 'GitLab', url: 'https://gitlab.com', icon: 'https://www.google.com/s2/favicons?domain=gitlab.com&sz=128', color: '#FC6D26', group: 'Source Code', description: 'DevOps platform' },
  { title: 'Bitbucket', url: 'https://bitbucket.org', icon: 'https://www.google.com/s2/favicons?domain=bitbucket.org&sz=128', color: '#0052CC', group: 'Source Code', description: 'Code hosting' },
  { title: 'Azure DevOps', url: 'https://dev.azure.com', icon: 'https://www.google.com/s2/favicons?domain=azure.com&sz=128', color: '#0078D4', group: 'Source Code', description: 'DevOps by Microsoft' },
  { title: 'Codeberg', url: 'https://codeberg.org', icon: 'https://www.google.com/s2/favicons?domain=codeberg.org&sz=128', color: '#2185D0', group: 'Source Code', description: 'Open-source Git hosting' },
  { title: 'Gitea', url: 'https://gitea.com', icon: 'https://www.google.com/s2/favicons?domain=gitea.com&sz=128', color: '#609926', group: 'Source Code', description: 'Lightweight Git service' },

  // Developer Tools
  { title: 'Cursor', url: 'https://www.cursor.com', icon: 'https://www.google.com/s2/favicons?domain=cursor.com&sz=128', color: '#000000', group: 'Developer Tools', description: 'AI-native code editor' },
  { title: 'Lovable', url: 'https://lovable.dev', icon: 'https://www.google.com/s2/favicons?domain=lovable.dev&sz=128', color: '#FF5C8D', group: 'Developer Tools', description: 'AI full-stack app builder' },
  { title: 'Bolt.new', url: 'https://bolt.new', icon: 'https://www.google.com/s2/favicons?domain=bolt.new&sz=128', color: '#1389FD', group: 'Developer Tools', description: 'In-browser AI app builder' },
  { title: 'v0 by Vercel', url: 'https://v0.dev', icon: 'https://www.google.com/s2/favicons?domain=v0.dev&sz=128', color: '#000000', group: 'Developer Tools', description: 'AI UI & React generator' },
  { title: 'Replit', url: 'https://replit.com', icon: 'https://www.google.com/s2/favicons?domain=replit.com&sz=128', color: '#F26207', group: 'Developer Tools', description: 'Cloud IDE & AI Agent' },
  { title: 'Supabase', url: 'https://supabase.com', icon: 'https://www.google.com/s2/favicons?domain=supabase.com&sz=128', color: '#3ECF8E', group: 'Developer Tools', description: 'Open-source Postgres backend' },
  { title: 'daily.dev', url: 'https://daily.dev', icon: 'https://www.google.com/s2/favicons?domain=daily.dev&sz=128', color: '#CE3DF3', group: 'Developer Tools', description: 'Developer news & feed' },
  { title: 'CodePen', url: 'https://codepen.io', icon: 'https://www.google.com/s2/favicons?domain=codepen.io&sz=128', color: '#000000', group: 'Developer Tools', description: 'Frontend code playground' },
  { title: 'Excalidraw', url: 'https://excalidraw.com', icon: 'https://www.google.com/s2/favicons?domain=excalidraw.com&sz=128', color: '#6965DB', group: 'Developer Tools', description: 'Virtual whiteboard diagrams' },
  { title: 'Stack Overflow', url: 'https://stackoverflow.com', icon: 'https://www.google.com/s2/favicons?domain=stackoverflow.com&sz=128', color: '#F48024', group: 'Developer Tools', description: 'Q&A for developers' },
  { title: 'MDN Web Docs', url: 'https://developer.mozilla.org', icon: 'https://www.google.com/s2/favicons?domain=developer.mozilla.org&sz=128', color: '#000000', group: 'Developer Tools', description: 'Web documentation' },
  { title: 'npm', url: 'https://npmjs.com', icon: 'https://www.google.com/s2/favicons?domain=npmjs.com&sz=128', color: '#CB3837', group: 'Developer Tools', description: 'Node.js packages' },
  { title: 'Docker Hub', url: 'https://hub.docker.com', icon: 'https://www.google.com/s2/favicons?domain=docker.com&sz=128', color: '#2496ED', group: 'Developer Tools', description: 'Container registry' },
  { title: 'Kubernetes Docs', url: 'https://kubernetes.io', icon: 'https://www.google.com/s2/favicons?domain=kubernetes.io&sz=128', color: '#326CE5', group: 'Developer Tools', description: 'Container orchestration' },
  { title: 'Postman', url: 'https://postman.com', icon: 'https://www.google.com/s2/favicons?domain=postman.com&sz=128', color: '#FF6C37', group: 'Developer Tools', description: 'API testing' },
  { title: 'Swagger', url: 'https://swagger.io', icon: 'https://www.google.com/s2/favicons?domain=swagger.io&sz=128', color: '#85EA2D', group: 'Developer Tools', description: 'API documentation' },
  { title: 'Vercel', url: 'https://vercel.com', icon: 'https://www.google.com/s2/favicons?domain=vercel.com&sz=128', color: '#000000', group: 'Developer Tools', description: 'Hosting & deployment' },
  { title: 'Netlify', url: 'https://netlify.com', icon: 'https://www.google.com/s2/favicons?domain=netlify.com&sz=128', color: '#00C7B7', group: 'Developer Tools', description: 'Web hosting' },
  { title: 'Cloudflare Dashboard', url: 'https://dash.cloudflare.com', icon: 'https://www.google.com/s2/favicons?domain=cloudflare.com&sz=128', color: '#F38020', group: 'Developer Tools', description: 'CDN & security' },

  // Search
  { title: 'Google', url: 'https://google.com', icon: 'https://www.google.com/s2/favicons?domain=google.com&sz=128', color: '#4285F4', group: 'Search', description: 'Search engine' },
  { title: 'Bing', url: 'https://bing.com', icon: 'https://www.google.com/s2/favicons?domain=bing.com&sz=128', color: '#00809D', group: 'Search', description: 'Search engine' },
  { title: 'DuckDuckGo', url: 'https://duckduckgo.com', icon: 'https://www.google.com/s2/favicons?domain=duckduckgo.com&sz=128', color: '#DE5833', group: 'Search', description: 'Privacy search engine' },
  { title: 'Brave Search', url: 'https://search.brave.com', icon: 'https://www.google.com/s2/favicons?domain=search.brave.com&sz=128', color: '#FB542B', group: 'Search', description: 'Private AI search engine' },
  { title: 'Kagi', url: 'https://kagi.com', icon: 'https://www.google.com/s2/favicons?domain=kagi.com&sz=128', color: '#FFB319', group: 'Search', description: 'Ad-free & AI search' },
  { title: 'Phind', url: 'https://www.phind.com', icon: 'https://www.google.com/s2/favicons?domain=phind.com&sz=128', color: '#1F2937', group: 'Search', description: 'AI search for developers' },
  { title: 'You.com', url: 'https://you.com', icon: 'https://www.google.com/s2/favicons?domain=you.com&sz=128', color: '#5D5FEF', group: 'Search', description: 'AI research search engine' },
  { title: 'Yahoo Search', url: 'https://search.yahoo.com', icon: 'https://www.google.com/s2/favicons?domain=yahoo.com&sz=128', color: '#6001D2', group: 'Search', description: 'Search engine' },

  // Social Media
  { title: 'Facebook', url: 'https://facebook.com', icon: 'https://www.google.com/s2/favicons?domain=facebook.com&sz=128', color: '#1877F2', group: 'Social Media', description: 'Social networking' },
  { title: 'Instagram', url: 'https://instagram.com', icon: 'https://www.google.com/s2/favicons?domain=instagram.com&sz=128', color: '#E4405F', group: 'Social Media', description: 'Photo sharing' },
  { title: 'X (Twitter)', url: 'https://x.com', icon: 'https://www.google.com/s2/favicons?domain=x.com&sz=128', color: '#000000', group: 'Social Media', description: 'Social networking' },
  { title: 'Bluesky', url: 'https://bsky.app', icon: 'https://www.google.com/s2/favicons?domain=bsky.app&sz=128', color: '#0085FF', group: 'Social Media', description: 'Open social network' },
  { title: 'Threads', url: 'https://threads.net', icon: 'https://www.google.com/s2/favicons?domain=threads.net&sz=128', color: '#000000', group: 'Social Media', description: 'Text-based social' },
  { title: 'TikTok', url: 'https://tiktok.com', icon: 'https://www.google.com/s2/favicons?domain=tiktok.com&sz=128', color: '#000000', group: 'Social Media', description: 'Short videos' },
  { title: 'LinkedIn', url: 'https://linkedin.com', icon: 'https://www.google.com/s2/favicons?domain=linkedin.com&sz=128', color: '#0A66C2', group: 'Social Media', description: 'Professional network' },
  { title: 'Reddit', url: 'https://reddit.com', icon: 'https://www.google.com/s2/favicons?domain=reddit.com&sz=128', color: '#FF4500', group: 'Social Media', description: 'News & communities' },
  { title: 'Pinterest', url: 'https://pinterest.com', icon: 'https://www.google.com/s2/favicons?domain=pinterest.com&sz=128', color: '#BD081C', group: 'Social Media', description: 'Image discovery' },
  { title: 'Substack', url: 'https://substack.com', icon: 'https://www.google.com/s2/favicons?domain=substack.com&sz=128', color: '#FF6719', group: 'Social Media', description: 'Creator newsletters' },
  { title: 'Medium', url: 'https://medium.com', icon: 'https://www.google.com/s2/favicons?domain=medium.com&sz=128', color: '#000000', group: 'Social Media', description: 'Stories & tech writing' },

  // Video & Streaming
  { title: 'YouTube', url: 'https://youtube.com', icon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=128', color: '#FF0000', group: 'Video & Streaming', description: 'Video platform' },
  { title: 'Netflix', url: 'https://netflix.com', icon: 'https://www.google.com/s2/favicons?domain=netflix.com&sz=128', color: '#E50914', group: 'Video & Streaming', description: 'Streaming service' },
  { title: 'Disney+', url: 'https://disneyplus.com', icon: 'https://www.google.com/s2/favicons?domain=disneyplus.com&sz=128', color: '#113CCF', group: 'Video & Streaming', description: 'Streaming service' },
  { title: 'Prime Video', url: 'https://primevideo.com', icon: 'https://www.google.com/s2/favicons?domain=primevideo.com&sz=128', color: '#00A8E1', group: 'Video & Streaming', description: 'Streaming by Amazon' },
  { title: 'Crunchyroll', url: 'https://www.crunchyroll.com', icon: 'https://www.google.com/s2/favicons?domain=crunchyroll.com&sz=128', color: '#F47521', group: 'Video & Streaming', description: 'Anime streaming' },
  { title: 'Twitch', url: 'https://twitch.tv', icon: 'https://www.google.com/s2/favicons?domain=twitch.tv&sz=128', color: '#9146FF', group: 'Video & Streaming', description: 'Live streaming' },
  { title: 'Kick', url: 'https://kick.com', icon: 'https://www.google.com/s2/favicons?domain=kick.com&sz=128', color: '#53FC18', group: 'Video & Streaming', description: 'Live streaming platform' },
  { title: 'Vimeo', url: 'https://vimeo.com', icon: 'https://www.google.com/s2/favicons?domain=vimeo.com&sz=128', color: '#1AB7EA', group: 'Video & Streaming', description: 'Creative video hosting' },
  { title: 'Spotify', url: 'https://open.spotify.com', icon: 'https://www.google.com/s2/favicons?domain=spotify.com&sz=128', color: '#1DB954', group: 'Video & Streaming', description: 'Music streaming' },
  { title: 'Apple Music', url: 'https://music.apple.com', icon: 'https://www.google.com/s2/favicons?domain=music.apple.com&sz=128', color: '#FC3C44', group: 'Video & Streaming', description: 'Music streaming' },
  { title: 'SoundCloud', url: 'https://soundcloud.com', icon: 'https://www.google.com/s2/favicons?domain=soundcloud.com&sz=128', color: '#FF5500', group: 'Video & Streaming', description: 'Music platform' },

  // Shopping
  { title: 'Amazon', url: 'https://amazon.com', icon: 'https://www.google.com/s2/favicons?domain=amazon.com&sz=128', color: '#FF9900', group: 'Shopping', description: 'Online marketplace' },
  { title: 'eBay', url: 'https://ebay.com', icon: 'https://www.google.com/s2/favicons?domain=ebay.com&sz=128', color: '#E53238', group: 'Shopping', description: 'Online auction' },
  { title: 'AliExpress', url: 'https://aliexpress.com', icon: 'https://www.google.com/s2/favicons?domain=aliexpress.com&sz=128', color: '#E43225', group: 'Shopping', description: 'Online marketplace' },
  { title: 'Temu', url: 'https://temu.com', icon: 'https://www.google.com/s2/favicons?domain=temu.com&sz=128', color: '#FB7701', group: 'Shopping', description: 'Online marketplace' },
  { title: 'Shopee', url: 'https://shopee.com', icon: 'https://www.google.com/s2/favicons?domain=shopee.com&sz=128', color: '#EE4D2D', group: 'Shopping', description: 'Online shopping' },
  { title: 'Etsy', url: 'https://etsy.com', icon: 'https://www.google.com/s2/favicons?domain=etsy.com&sz=128', color: '#F1641E', group: 'Shopping', description: 'Handmade & vintage' },
  { title: 'Walmart', url: 'https://walmart.com', icon: 'https://www.google.com/s2/favicons?domain=walmart.com&sz=128', color: '#0071DC', group: 'Shopping', description: 'Retail marketplace' },
  { title: 'Best Buy', url: 'https://www.bestbuy.com', icon: 'https://www.google.com/s2/favicons?domain=bestbuy.com&sz=128', color: '#0046BE', group: 'Shopping', description: 'Electronics & tech retail' },

  // Finance
  { title: 'PayPal', url: 'https://paypal.com', icon: 'https://www.google.com/s2/favicons?domain=paypal.com&sz=128', color: '#003087', group: 'Finance', description: 'Online payments' },
  { title: 'Wise', url: 'https://wise.com', icon: 'https://www.google.com/s2/favicons?domain=wise.com&sz=128', color: '#9FE870', group: 'Finance', description: 'International transfers' },
  { title: 'Revolut', url: 'https://www.revolut.com', icon: 'https://www.google.com/s2/favicons?domain=revolut.com&sz=128', color: '#0075EB', group: 'Finance', description: 'Digital banking & FX' },
  { title: 'Stripe Dashboard', url: 'https://dashboard.stripe.com', icon: 'https://www.google.com/s2/favicons?domain=stripe.com&sz=128', color: '#635BFF', group: 'Finance', description: 'Payment processing' },
  { title: 'Binance', url: 'https://binance.com', icon: 'https://www.google.com/s2/favicons?domain=binance.com&sz=128', color: '#F0B90B', group: 'Finance', description: 'Crypto exchange' },
  { title: 'Coinbase', url: 'https://coinbase.com', icon: 'https://www.google.com/s2/favicons?domain=coinbase.com&sz=128', color: '#0052FF', group: 'Finance', description: 'Crypto exchange' },
  { title: 'TradingView', url: 'https://tradingview.com', icon: 'https://www.google.com/s2/favicons?domain=tradingview.com&sz=128', color: '#2962FF', group: 'Finance', description: 'Financial charts' },
  { title: 'Yahoo Finance', url: 'https://finance.yahoo.com', icon: 'https://www.google.com/s2/favicons?domain=finance.yahoo.com&sz=128', color: '#6001D2', group: 'Finance', description: 'Market news & quotes' },

  // News
  { title: 'BBC', url: 'https://bbc.com', icon: 'https://www.google.com/s2/favicons?domain=bbc.com&sz=128', color: '#BB1919', group: 'News', description: 'World news' },
  { title: 'CNN', url: 'https://cnn.com', icon: 'https://www.google.com/s2/favicons?domain=cnn.com&sz=128', color: '#CC0000', group: 'News', description: 'News network' },
  { title: 'Reuters', url: 'https://reuters.com', icon: 'https://www.google.com/s2/favicons?domain=reuters.com&sz=128', color: '#FF8000', group: 'News', description: 'News agency' },
  { title: 'Bloomberg', url: 'https://bloomberg.com', icon: 'https://www.google.com/s2/favicons?domain=bloomberg.com&sz=128', color: '#000000', group: 'News', description: 'Financial news' },
  { title: 'The Verge', url: 'https://theverge.com', icon: 'https://www.google.com/s2/favicons?domain=theverge.com&sz=128', color: '#000000', group: 'News', description: 'Tech news' },
  { title: 'TechCrunch', url: 'https://techcrunch.com', icon: 'https://www.google.com/s2/favicons?domain=techcrunch.com&sz=128', color: '#00A562', group: 'News', description: 'Tech news' },
  { title: 'Ars Technica', url: 'https://arstechnica.com', icon: 'https://www.google.com/s2/favicons?domain=arstechnica.com&sz=128', color: '#FF4E00', group: 'News', description: 'Tech & science news' },
  { title: 'MIT Technology Review', url: 'https://www.technologyreview.com', icon: 'https://www.google.com/s2/favicons?domain=technologyreview.com&sz=128', color: '#000000', group: 'News', description: 'AI & emerging tech' },
  { title: "There's An AI For That", url: 'https://theresanaiforthat.com', icon: 'https://www.google.com/s2/favicons?domain=theresanaiforthat.com&sz=128', color: '#3B82F6', group: 'News', description: 'Trending AI tools directory' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com', icon: 'https://www.google.com/s2/favicons?domain=ycombinator.com&sz=128', color: '#FF6600', group: 'News', description: 'Tech news' },
  { title: 'Product Hunt', url: 'https://producthunt.com', icon: 'https://www.google.com/s2/favicons?domain=producthunt.com&sz=128', color: '#DA552F', group: 'News', description: 'New products daily' },

  // Maps & Travel
  { title: 'Google Maps', url: 'https://maps.google.com', icon: 'https://www.google.com/s2/favicons?domain=maps.google.com&sz=128', color: '#4285F4', group: 'Maps & Travel', description: 'Maps & navigation' },
  { title: 'Waze', url: 'https://waze.com', icon: 'https://www.google.com/s2/favicons?domain=waze.com&sz=128', color: '#33CCFF', group: 'Maps & Travel', description: 'GPS navigation' },
  { title: 'Booking.com', url: 'https://booking.com', icon: 'https://www.google.com/s2/favicons?domain=booking.com&sz=128', color: '#003580', group: 'Maps & Travel', description: 'Hotel bookings' },
  { title: 'Airbnb', url: 'https://airbnb.com', icon: 'https://www.google.com/s2/favicons?domain=airbnb.com&sz=128', color: '#FF5A5F', group: 'Maps & Travel', description: 'Vacation rentals' },
  { title: 'Agoda', url: 'https://agoda.com', icon: 'https://www.google.com/s2/favicons?domain=agoda.com&sz=128', color: '#E42536', group: 'Maps & Travel', description: 'Hotel bookings' },
  { title: 'Expedia', url: 'https://expedia.com', icon: 'https://www.google.com/s2/favicons?domain=expedia.com&sz=128', color: '#FBCE00', group: 'Maps & Travel', description: 'Travel bookings' },
  { title: 'Tripadvisor', url: 'https://www.tripadvisor.com', icon: 'https://www.google.com/s2/favicons?domain=tripadvisor.com&sz=128', color: '#34E0A1', group: 'Maps & Travel', description: 'Travel reviews & guides' },
  { title: 'Flightradar24', url: 'https://www.flightradar24.com', icon: 'https://www.google.com/s2/favicons?domain=flightradar24.com&sz=128', color: '#1A73E8', group: 'Maps & Travel', description: 'Live flight tracker' },

  // Learning
  { title: 'Coursera', url: 'https://coursera.org', icon: 'https://www.google.com/s2/favicons?domain=coursera.org&sz=128', color: '#0056D2', group: 'Learning', description: 'Online courses' },
  { title: 'Udemy', url: 'https://udemy.com', icon: 'https://www.google.com/s2/favicons?domain=udemy.com&sz=128', color: '#A435F0', group: 'Learning', description: 'Online courses' },
  { title: 'Khan Academy', url: 'https://khanacademy.org', icon: 'https://www.google.com/s2/favicons?domain=khanacademy.org&sz=128', color: '#14BF96', group: 'Learning', description: 'Free education' },
  { title: 'edX', url: 'https://edx.org', icon: 'https://www.google.com/s2/favicons?domain=edx.org&sz=128', color: '#02262B', group: 'Learning', description: 'Online courses' },
  { title: 'freeCodeCamp', url: 'https://freecodecamp.org', icon: 'https://www.google.com/s2/favicons?domain=freecodecamp.org&sz=128', color: '#0A0A23', group: 'Learning', description: 'Learn to code' },
  { title: 'W3Schools', url: 'https://w3schools.com', icon: 'https://www.google.com/s2/favicons?domain=w3schools.com&sz=128', color: '#04AA6D', group: 'Learning', description: 'Web tutorials' },
  { title: 'Duolingo', url: 'https://www.duolingo.com', icon: 'https://www.google.com/s2/favicons?domain=duolingo.com&sz=128', color: '#58CC02', group: 'Learning', description: 'Language learning' },
  { title: 'roadmap.sh', url: 'https://roadmap.sh', icon: 'https://www.google.com/s2/favicons?domain=roadmap.sh&sz=128', color: '#111827', group: 'Learning', description: 'Developer learning paths' },
  { title: 'Kaggle', url: 'https://www.kaggle.com', icon: 'https://www.google.com/s2/favicons?domain=kaggle.com&sz=128', color: '#20BEFF', group: 'Learning', description: 'AI datasets & competitions' },
  { title: 'LeetCode', url: 'https://leetcode.com', icon: 'https://www.google.com/s2/favicons?domain=leetcode.com&sz=128', color: '#FFA116', group: 'Learning', description: 'Coding interview practice' },

  // Design
  { title: 'Figma', url: 'https://figma.com', icon: 'https://www.google.com/s2/favicons?domain=figma.com&sz=128', color: '#A259FF', group: 'Design', description: 'UI design tool' },
  { title: 'Canva', url: 'https://canva.com', icon: 'https://www.google.com/s2/favicons?domain=canva.com&sz=128', color: '#00C4CC', group: 'Design', description: 'Graphic design' },
  { title: 'Adobe Firefly', url: 'https://firefly.adobe.com', icon: 'https://www.google.com/s2/favicons?domain=firefly.adobe.com&sz=128', color: '#FF0000', group: 'Design', description: 'Generative AI for design' },
  { title: 'Adobe Express', url: 'https://express.adobe.com', icon: 'https://www.google.com/s2/favicons?domain=adobe.com&sz=128', color: '#FF0000', group: 'Design', description: 'Quick design tool' },
  { title: 'Framer', url: 'https://www.framer.com', icon: 'https://www.google.com/s2/favicons?domain=framer.com&sz=128', color: '#0055FF', group: 'Design', description: 'Interactive web & AI sites' },
  { title: 'Dribbble', url: 'https://dribbble.com', icon: 'https://www.google.com/s2/favicons?domain=dribbble.com&sz=128', color: '#EA4C89', group: 'Design', description: 'Design inspiration' },
  { title: 'Behance', url: 'https://behance.net', icon: 'https://www.google.com/s2/favicons?domain=behance.net&sz=128', color: '#1769FF', group: 'Design', description: 'Creative portfolio' },
  { title: 'Unsplash', url: 'https://unsplash.com', icon: 'https://www.google.com/s2/favicons?domain=unsplash.com&sz=128', color: '#000000', group: 'Design', description: 'Free stock photos' },
  { title: 'Pexels', url: 'https://pexels.com', icon: 'https://www.google.com/s2/favicons?domain=pexels.com&sz=128', color: '#05A081', group: 'Design', description: 'Free stock photos' },
  { title: 'Coolors', url: 'https://coolors.co', icon: 'https://www.google.com/s2/favicons?domain=coolors.co&sz=128', color: '#0066FF', group: 'Design', description: 'Color palette generator' },
  { title: 'Lucide', url: 'https://lucide.dev', icon: 'https://www.google.com/s2/favicons?domain=lucide.dev&sz=128', color: '#F56565', group: 'Design', description: 'Open-source icon library' },

  // Password Managers
  { title: 'Bitwarden', url: 'https://bitwarden.com', icon: 'https://www.google.com/s2/favicons?domain=bitwarden.com&sz=128', color: '#175DDC', group: 'Password Managers', description: 'Password manager' },
  { title: '1Password', url: 'https://1password.com', icon: 'https://www.google.com/s2/favicons?domain=1password.com&sz=128', color: '#0572EC', group: 'Password Managers', description: 'Password manager' },
  { title: 'LastPass', url: 'https://lastpass.com', icon: 'https://www.google.com/s2/favicons?domain=lastpass.com&sz=128', color: '#D11C1C', group: 'Password Managers', description: 'Password manager' },
  { title: 'Dashlane', url: 'https://dashlane.com', icon: 'https://www.google.com/s2/favicons?domain=dashlane.com&sz=128', color: '#0078FF', group: 'Password Managers', description: 'Password manager' },

  // Cloud Platforms
  { title: 'AWS Console', url: 'https://aws.amazon.com/console', icon: 'https://www.google.com/s2/favicons?domain=aws.amazon.com&sz=128', color: '#FF9900', group: 'Cloud Platforms', description: 'Amazon cloud' },
  { title: 'Google Cloud Console', url: 'https://console.cloud.google.com', icon: 'https://www.google.com/s2/favicons?domain=cloud.google.com&sz=128', color: '#4285F4', group: 'Cloud Platforms', description: 'Google cloud' },
  { title: 'Microsoft Azure Portal', url: 'https://portal.azure.com', icon: 'https://www.google.com/s2/favicons?domain=azure.com&sz=128', color: '#0078D4', group: 'Cloud Platforms', description: 'Microsoft cloud' },
  { title: 'DigitalOcean', url: 'https://digitalocean.com', icon: 'https://www.google.com/s2/favicons?domain=digitalocean.com&sz=128', color: '#0080FF', group: 'Cloud Platforms', description: 'Cloud hosting' },
  { title: 'Railway', url: 'https://railway.app', icon: 'https://www.google.com/s2/favicons?domain=railway.app&sz=128', color: '#0B0D0E', group: 'Cloud Platforms', description: 'Instant app & DB cloud' },
  { title: 'Render', url: 'https://render.com', icon: 'https://www.google.com/s2/favicons?domain=render.com&sz=128', color: '#46E3B7', group: 'Cloud Platforms', description: 'Cloud application hosting' },
  { title: 'Fly.io', url: 'https://fly.io', icon: 'https://www.google.com/s2/favicons?domain=fly.io&sz=128', color: '#7B36ED', group: 'Cloud Platforms', description: 'Global edge app hosting' },
  { title: 'Oracle Cloud', url: 'https://cloud.oracle.com', icon: 'https://www.google.com/s2/favicons?domain=oracle.com&sz=128', color: '#C74634', group: 'Cloud Platforms', description: 'Oracle cloud' },
  { title: 'Vultr', url: 'https://vultr.com', icon: 'https://www.google.com/s2/favicons?domain=vultr.com&sz=128', color: '#007BFC', group: 'Cloud Platforms', description: 'Cloud hosting' },
  { title: 'Linode', url: 'https://linode.com', icon: 'https://www.google.com/s2/favicons?domain=linode.com&sz=128', color: '#00B050', group: 'Cloud Platforms', description: 'Cloud hosting' },

  // DevOps
  { title: 'Grafana', url: 'https://grafana.com', icon: 'https://www.google.com/s2/favicons?domain=grafana.com&sz=128', color: '#F46800', group: 'DevOps', description: 'Monitoring dashboards' },
  { title: 'Prometheus', url: 'https://prometheus.io', icon: 'https://www.google.com/s2/favicons?domain=prometheus.io&sz=128', color: '#E6522C', group: 'DevOps', description: 'Metrics monitoring' },
  { title: 'Sentry', url: 'https://sentry.io', icon: 'https://www.google.com/s2/favicons?domain=sentry.io&sz=128', color: '#362D59', group: 'DevOps', description: 'Error & trace monitoring' },
  { title: 'Datadog', url: 'https://www.datadoghq.com', icon: 'https://www.google.com/s2/favicons?domain=datadoghq.com&sz=128', color: '#632CA6', group: 'DevOps', description: 'Cloud observability' },
  { title: 'Terraform Registry', url: 'https://registry.terraform.io', icon: 'https://www.google.com/s2/favicons?domain=terraform.io&sz=128', color: '#844FBA', group: 'DevOps', description: 'Infrastructure as code' },
  { title: 'Rancher', url: 'https://rancher.com', icon: 'https://www.google.com/s2/favicons?domain=rancher.com&sz=128', color: '#0075A8', group: 'DevOps', description: 'Kubernetes management' },
  { title: 'Portainer', url: 'https://portainer.io', icon: 'https://www.google.com/s2/favicons?domain=portainer.io&sz=128', color: '#13BEF9', group: 'DevOps', description: 'Container management' },
  { title: 'Jenkins', url: 'https://jenkins.io', icon: 'https://www.google.com/s2/favicons?domain=jenkins.io&sz=128', color: '#D33833', group: 'DevOps', description: 'CI/CD automation' },
  { title: 'Argo CD', url: 'https://argo-cd.readthedocs.io', icon: 'https://www.google.com/s2/favicons?domain=readthedocs.io&sz=128', color: '#EF7B4D', group: 'DevOps', description: 'GitOps for Kubernetes' },
  { title: 'Harbor', url: 'https://goharbor.io', icon: 'https://www.google.com/s2/favicons?domain=goharbor.io&sz=128', color: '#4495D7', group: 'DevOps', description: 'Container registry' },
  { title: 'SonarQube', url: 'https://sonarqube.org', icon: 'https://www.google.com/s2/favicons?domain=sonarqube.org&sz=128', color: '#4E9BCD', group: 'DevOps', description: 'Code quality' },

  // Entertainment
  { title: 'IMDb', url: 'https://imdb.com', icon: 'https://www.google.com/s2/favicons?domain=imdb.com&sz=128', color: '#F5C518', group: 'Entertainment', description: 'Movie database' },
  { title: 'Rotten Tomatoes', url: 'https://www.rottentomatoes.com', icon: 'https://www.google.com/s2/favicons?domain=rottentomatoes.com&sz=128', color: '#FA320A', group: 'Entertainment', description: 'Movie & TV reviews' },
  { title: 'Letterboxd', url: 'https://letterboxd.com', icon: 'https://www.google.com/s2/favicons?domain=letterboxd.com&sz=128', color: '#00D735', group: 'Entertainment', description: 'Movie social network' },
  { title: 'Steam', url: 'https://store.steampowered.com', icon: 'https://www.google.com/s2/favicons?domain=steampowered.com&sz=128', color: '#1B2838', group: 'Entertainment', description: 'PC gaming' },
  { title: 'Epic Games Store', url: 'https://store.epicgames.com', icon: 'https://www.google.com/s2/favicons?domain=epicgames.com&sz=128', color: '#0078F2', group: 'Entertainment', description: 'PC gaming' },
  { title: 'GOG', url: 'https://gog.com', icon: 'https://www.google.com/s2/favicons?domain=gog.com&sz=128', color: '#86328A', group: 'Entertainment', description: 'DRM-free gaming' },
  { title: 'itch.io', url: 'https://itch.io', icon: 'https://www.google.com/s2/favicons?domain=itch.io&sz=128', color: '#FA5C5C', group: 'Entertainment', description: 'Indie games marketplace' },
  { title: 'Chess.com', url: 'https://chess.com', icon: 'https://www.google.com/s2/favicons?domain=chess.com&sz=128', color: '#7FA650', group: 'Entertainment', description: 'Online chess' },
];

function createId() {
  return `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function defaultState() {
  return {
    shortcuts: DEFAULT_SHORTCUTS.map((item) => ({ ...item })),
    archived: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

async function readRaw() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return result[STORAGE_KEY] ?? null;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function writeRaw(state) {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: state });
    return;
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function normalizeLoadedState(raw) {
  return {
    shortcuts: Array.isArray(raw.shortcuts) ? raw.shortcuts : defaultState().shortcuts,
    archived: Array.isArray(raw.archived) ? raw.archived : [],
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

export async function loadState() {
  const [saved, synced] = await Promise.all([readRaw(), syncClient.read()]);

  if (!saved) {
    if (synced && synced.settings?.syncEnabled !== false) {
      const restored = normalizeLoadedState(mergeSyncedIntoLocal(synced, null));
      await writeRaw(restored);
      return restored;
    }
    return defaultState();
  }

  const localState = normalizeLoadedState(saved);
  if (
    synced &&
    localState.settings.syncEnabled !== false &&
    synced.settings?.syncEnabled !== false &&
    (Number(synced.updatedAt) || 0) > localState.updatedAt
  ) {
    const merged = normalizeLoadedState(mergeSyncedIntoLocal(synced, localState));
    await writeRaw(merged);
    return merged;
  }

  return localState;
}

export async function saveState(state) {
  const payload = {
    shortcuts: state.shortcuts,
    archived: state.archived || [],
    settings: state.settings,
    updatedAt: Date.now(),
  };
  await writeRaw(payload);
  await syncClient.write(payload);
  return payload;
}

export async function resetState() {
  const state = defaultState();
  await saveState(state);
  return state;
}

// ── Notes & Recent localStorage helpers ──────────────────

const NOTES_KEY = 'linkDashboard_notes';
const RECENT_KEY = 'linkDashboard_recent';

async function readNotes() {
  try {
    return localStorage.getItem(NOTES_KEY) || '';
  } catch {
    return '';
  }
}

async function writeNotes(text) {
  try {
    localStorage.setItem(NOTES_KEY, String(text ?? ''));
  } catch (err) {
    console.error('Failed to write notes', err);
  }
}

async function readRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
}

async function writeRecent(recent) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent || []));
  } catch (err) {
    console.error('Failed to write recent', err);
  }
}

export { normalizeUrl, faviconFromUrl } from './url.js';

export {
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  STORE_CATALOG,
  createId,
  readNotes,
  writeNotes,
  readRecent,
  writeRecent,
};

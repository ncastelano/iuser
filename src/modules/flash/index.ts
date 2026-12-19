// src/modules/flash/index.ts — API pública do domínio "Flash" (feed de pessoas)
export * from './domain'
export { PAGE_SIZE, fetchFeed, fetchFiltered, fetchUnseen, markFlashSeen, authorImage, mediaSrc, authorAvatarUrl, postFlash, deleteFlash, setLiked, setFollowing, fetchComments, addComment, deleteComment, countShare, fetchRadarFlashes } from './load'
export type { FlashComment, RadarFlash } from './load'

export type PublicMission = {
  id: string;
  sealed: boolean;
  isSurprise: boolean;
  title: string | null;
  placeName: string | null;
  body: string | null;
  lat: number | null;
  lng: number | null;
  xpReward: number | null;
  authorName: string | null;
  isMine: boolean;
  accepted: boolean;
  youMarked: boolean;
  partnerMarked: boolean;
  complete: boolean;
};

export type PublicAchievement = {
  id: string;
  title: string;
  body: string;
  unlocked: boolean;
};

export type PublicJournalEntry = {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
  missionId: string | null;
  missionTitle: string | null;
};

export type GameState = {
  inviteCode: string;
  xp: number;
  level: number;
  levelName: string;
  levelCurrent: number;
  levelSpan: number;
  players: { displayName: string; isYou: boolean }[];
  missions: PublicMission[];
  achievements: PublicAchievement[];
  journal: PublicJournalEntry[];
};

export type PublicState = GameState & { sample: boolean };

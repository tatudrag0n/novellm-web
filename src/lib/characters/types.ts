export interface CharacterRow {
  id: string;
  workId: string;
  name: string;
  kana: string;
  aliases: string[];
  color: string | null;
  role: string;
  age: string;
  appearance: string;
  personality: string;
  background: string;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterInput {
  name: string;
  kana?: string;
  aliases?: string[];
  color?: string | null;
  role?: string;
  age?: string;
  appearance?: string;
  personality?: string;
  background?: string;
  notes?: string;
}

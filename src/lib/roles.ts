export type Role = "viewer" | "admin" | "owner";

export const ROLE_LABELS: Readonly<Record<Role, string>> = { owner: "擁有者", admin: "管理員", viewer: "檢視者" };

export const ROLE_DESCRIPTIONS: Readonly<Record<Role, string>> = {
  viewer: "看所有網站的報表與已存報表，也可以問 Tallyo。",
  admin: "另外可以新增網站、改設定、管理目標與報表、邀請成員。",
  owner: "另外可以管理帳單、刪除網站與組織，也只有擁有者能指定擁有者。",
};

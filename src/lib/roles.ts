import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": {
    owner: "擁有者",
    admin: "管理員",
    viewer: "檢視者",
    viewerCan: "看所有網站的報表與已存報表，也可以問 Tallyo。",
    adminCan: "另外可以新增網站、改設定、管理目標與報表、邀請成員。",
    ownerCan: "另外可以管理帳單、刪除網站與組織，也只有擁有者能指定擁有者。",
  },
  "zh-CN": {
    owner: "所有者",
    admin: "管理员",
    viewer: "查看者",
    viewerCan: "可以查看所有网站的报表与已保存报表，也可以问 Tallyo。",
    adminCan: "此外还可以添加网站、修改设置、管理目标与报表、邀请成员。",
    ownerCan: "此外还可以管理账单、删除网站与组织；只有所有者能指定其他所有者。",
  },
  en: {
    owner: "Owner",
    admin: "Admin",
    viewer: "Viewer",
    viewerCan: "Sees every site's reports and saved reports, and can ask Tallyo.",
    adminCan: "Can also add sites, change settings, manage goals and reports, and invite members.",
    ownerCan: "Can also manage billing and delete sites and the organization; only owners can make someone an owner.",
  },
});

export type Role = "viewer" | "admin" | "owner";

export const ROLE_LABELS: Readonly<Record<Role, string>> = { owner: m("owner"), admin: m("admin"), viewer: m("viewer") };

export const ROLE_DESCRIPTIONS: Readonly<Record<Role, string>> = {
  viewer: m("viewerCan"),
  admin: m("adminCan"),
  owner: m("ownerCan"),
};

import { useActionQuery, useSession } from "@parlor/client/react";
import { LanguageCircleIcon, Logout01Icon, UserCircleIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";

import { auth } from "../auth/client.js";
import { Icon } from "../components/icon.js";
import { UnfoldIcon } from "../components/icons.js";
import { Avatar } from "../components/ui/avatar.js";
import { Menu, MenuCheckItem, MenuItem, MenuLink, MenuSeparator, MenuSubmenu } from "../components/ui/overlay.js";
import { HTML_LANG, LOCALES } from "../../i18n/index.js";
import { locale, messages } from "../i18n/index.js";
import { LOCALE_NAMES, switchLocale } from "../i18n/switch.js";
import { useActiveOrg } from "../lib/active-org.js";
import { cx } from "../lib/cx.js";
import { ROLE_LABELS } from "../lib/roles.js";

const m = messages({
  "zh-TW": { menu: "帳號選單", profile: "個人資料", language: "語言", signOut: "登出" },
  "zh-CN": { menu: "账号菜单", profile: "个人资料", language: "语言", signOut: "退出登录" },
  en: { menu: "Account menu", profile: "Profile", language: "Language", signOut: "Sign out" },
});

export function UserMenu({ collapsed }: { readonly collapsed: boolean }) {
  const session = useSession();
  const profile = useActionQuery("getProfile", {});
  const role = useActiveOrg()?.role;
  if (session.status !== "signed-in") return null;
  const name = profile.data?.name ?? session.user.name;
  return (
    <Menu
      side="top"
      align="start"
      width={232}
      label={m("menu")}
      triggerClassName={cx(
        "flex w-full items-center gap-2.5 rounded-lg text-left outline-none transition-colors hover:bg-ink/[0.05] active:scale-[0.98] focus-visible:shadow-focus data-[popup-open]:bg-ink/[0.05]",
        collapsed ? "justify-center p-1" : "px-2.5 py-2",
      )}
      trigger={
        <>
          <Avatar kind="person" name={name} image={profile.data?.image} size={32} />
          {collapsed ? null : (
            <>
              <span className="grid min-w-0 flex-1 gap-px">
                <b className="truncate text-13 font-medium text-ink">{name}</b>
                <small className="truncate text-12 text-mute-2">{role ? ROLE_LABELS[role] : session.user.email}</small>
              </span>
              <Icon icon={UnfoldIcon} size={14} className="text-faint" />
            </>
          )}
        </>
      }
    >
      <div className="px-2 pt-1.5 pb-2">
        <p className="truncate text-13 font-medium text-ink">{name}</p>
        <p className="truncate text-12 text-mute-2">{session.user.email}</p>
      </div>
      <MenuSeparator />
      <MenuLink icon={UserCircleIcon} render={<Link to="/settings/profile" />}>
        {m("profile")}
      </MenuLink>
      <MenuSubmenu icon={LanguageCircleIcon} label={m("language")} hint={LOCALE_NAMES[locale]}>
        {LOCALES.map((option) => (
          <MenuCheckItem key={option} checked={option === locale} onSelect={() => switchLocale(option)}>
            <span lang={HTML_LANG[option]}>{LOCALE_NAMES[option]}</span>
          </MenuCheckItem>
        ))}
      </MenuSubmenu>
      <MenuItem icon={Logout01Icon} onSelect={() => void auth.signOut()}>
        {m("signOut")}
      </MenuItem>
    </Menu>
  );
}

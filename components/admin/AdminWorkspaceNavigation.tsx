"use client";

export type AdminWorkspaceTab =
  | "users"
  | "admins"
  | "api-keys"
  | "chat-test"
  | "accounts"
  | "templates"
  | "profile";

interface AdminWorkspaceNavigationProps {
  activeTab: AdminWorkspaceTab;
  isPlatformAdmin: boolean;
  onTabChange: (tab: AdminWorkspaceTab) => void;
}

type NavigationItem = {
  id: AdminWorkspaceTab;
  label: string;
};

function NavigationGroup({
  label,
  items,
  activeTab,
  isPlatformAdmin,
  onTabChange,
}: {
  label: string;
  items: NavigationItem[];
  activeTab: AdminWorkspaceTab;
  isPlatformAdmin: boolean;
  onTabChange: (tab: AdminWorkspaceTab) => void;
}) {
  return (
    <section className="min-w-0">
      <p
        className={`mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.16em] ${
          isPlatformAdmin
            ? "text-indigo-700 dark:text-indigo-300"
            : "text-emerald-800 dark:text-emerald-300"
        }`}
      >
        {label}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {items.map(({ id, label: itemLabel }) => {
          const isActive = activeTab === id;
          const activeColor = isPlatformAdmin
            ? "bg-indigo-700 shadow-indigo-900/15"
            : "bg-emerald-700 shadow-emerald-900/15";
          const inactiveColors = isPlatformAdmin
            ? "text-slate-600 hover:bg-indigo-50 hover:text-indigo-800 dark:text-slate-400 dark:hover:bg-indigo-900/30 dark:hover:text-indigo-200"
            : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-800 dark:text-slate-400 dark:hover:bg-emerald-900/30 dark:hover:text-emerald-200";

          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              aria-current={isActive ? "page" : undefined}
              className={`min-h-11 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors sm:text-center ${
                isActive
                  ? `${activeColor} text-white shadow-md`
                  : inactiveColors
              }`}
            >
              {itemLabel}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function AdminWorkspaceNavigation({
  activeTab,
  isPlatformAdmin,
  onTabChange,
}: AdminWorkspaceNavigationProps) {
  const primaryItems: NavigationItem[] = isPlatformAdmin
    ? [
        { id: "users", label: "User directory" },
        { id: "admins", label: "Admin access" },
        { id: "templates", label: "My templates" },
      ]
    : [
        { id: "accounts", label: "Accounts" },
        { id: "templates", label: "Templates" },
        { id: "profile", label: "Profile" },
      ];

  const integrationItems: NavigationItem[] = [
    { id: "api-keys", label: "API Keys" },
    { id: "chat-test", label: "Messages" },
  ];

  return (
    <nav
      aria-label={
        isPlatformAdmin
          ? "Super Admin sections"
          : "Admin workspace sections"
      }
      className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[1fr_auto] sm:items-end sm:p-4 dark:border-slate-700 dark:bg-slate-900"
    >
      <NavigationGroup
        label={isPlatformAdmin ? "Platform controls" : "Workspace tools"}
        items={primaryItems}
        activeTab={activeTab}
        isPlatformAdmin={isPlatformAdmin}
        onTabChange={onTabChange}
      />
      <div className="border-t border-slate-200 pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0 dark:border-slate-700">
        <NavigationGroup
          label={isPlatformAdmin ? "Personal integrations" : "Integrations"}
          items={integrationItems}
          activeTab={activeTab}
          isPlatformAdmin={isPlatformAdmin}
          onTabChange={onTabChange}
        />
      </div>
    </nav>
  );
}

"use client";

import { Suspense } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { Plus } from "lucide-react";

import {
  staggerContainer,
  fadeInVariants,
} from "@/utils/animations/animations";
import Loading from "@/components/common/Loading/Loading";
import {
  useStatusUpdates,
  type StatusUser,
} from "@/hooks/status/useStatusUpdates";

const Navbar = dynamic(() => import("@/components/common/Navbar/Navbar"));
const StatusViewer = dynamic(
  () => import("@/components/common/StatusViewer/StatusViewer"),
  { ssr: false },
);
const StatusCard = dynamic(
  () => import("@/components/common/StatusCard/StatusCard"),
  { ssr: false },
);

interface Theme {
  wallpaper: string;
  textSize?: string;
  primary?: string;
}

export default function StatusPage({
  user,
  theme,
  onLogout,
}: {
  user: StatusUser;
  theme: Theme;
  onLogout?: () => void;
}) {
  const {
    contactStatuses,
    myStatus,
    uploading,
    statusError,
    loadingStatuses,
    viewerItems,
    viewerStart,
    handleStatusUpload,
    handleStatusView,
    openViewer,
    closeViewer,
  } = useStatusUpdates(user);

  return (
    <Suspense fallback={<Loading />}>
      <div className={`min-h-screen ${theme.wallpaper} dark:bg-neutral-950 dark:bg-none`}>
        <Navbar user={user} onLogout={onLogout} />

        <div className="max-w-7xl mx-auto px-4 py-6">
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6"
          >
            <h1
              className={`text-3xl font-bold text-gray-800 dark:text-slate-100 mb-4 ${theme.textSize}`}
            >
              Status Updates
            </h1>
          </motion.div>

          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            className="space-y-6"
          >
            <motion.div
              variants={fadeInVariants}
              className="rounded-2xl bg-white p-4 shadow-lg dark:bg-slate-900 sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100">
                  My Status
                </h2>
                <label
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-white shadow-sm ${
                    uploading ? "pointer-events-none opacity-50" : ""
                  }`}
                  style={{ backgroundColor: theme.primary }}
                >
                  <Plus className="h-4 w-4" />
                  <span>{uploading ? "Uploading…" : "Add status"}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleStatusUpload}
                    className="sr-only"
                    disabled={uploading}
                  />
                </label>
              </div>

              {myStatus ? (
                <StatusCard
                  status={{
                    user: myStatus.name,
                    avatar: myStatus.avatar,
                    type: myStatus.type,
                    timestamp: myStatus.timestamp,
                    views: myStatus.views,
                    showViews: true,
                  }}
                  theme={theme}
                />
              ) : (
                <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 dark:bg-slate-800 sm:p-4">
                  <Image
                    src={user.photo || "/logo/logo.png"}
                    alt={user.name || "User"}
                    width={56}
                    height={56}
                    className="h-14 w-14 rounded-full object-cover"
                  />
                  <div>
                    <p className="font-medium text-gray-800 dark:text-slate-100">
                      Share a status update
                    </p>
                    <p className="text-sm text-gray-500 dark:text-slate-400">
                      Photos and videos disappear after 24 hours.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>

            <motion.div
              variants={fadeInVariants}
              className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-lg"
            >
              <h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100 mb-4">
                Recent Updates
              </h2>

              <div className="space-y-2">
                {loadingStatuses ? (
                  <p className="text-gray-500 dark:text-slate-400 text-center py-8">
                    Loading status updates...
                  </p>
                ) : statusError ? (
                  <p className="text-red-500 dark:text-red-400 text-center py-8">{statusError}</p>
                ) : Object.keys(contactStatuses).length === 0 ? (
                  <p className="text-gray-500 dark:text-slate-400 text-center py-8">
                    No status updates from your contacts
                  </p>
                ) : (
                  Object.entries(contactStatuses).map(([uid, statuses]) => {
                    const latestStatus = statuses[0];
                    const hasUnviewed = statuses.some(
                      (status) => !status.hasViewed,
                    );
                    return (
                      <div
                        key={uid}
                        role="button"
                        tabIndex={0}
                        onClick={() => openViewer(uid, 0)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openViewer(uid, 0);
                          }
                        }}
                        className="cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        aria-label={`View ${statuses.length} status update${statuses.length === 1 ? "" : "s"} from ${latestStatus?.name || uid}`}
                      >
                        <StatusCard
                          status={{
                            user: latestStatus?.name || uid,
                            avatar: latestStatus?.avatar || "",
                            type: latestStatus?.type || "image",
                            timestamp: latestStatus?.timestamp || new Date(),
                            views: latestStatus?.views || 0,
                            hasUnviewed,
                            statusCount: statuses.length,
                            showViews: false,
                          }}
                          theme={theme}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        </div>

        {viewerItems && (
          <StatusViewer
            items={viewerItems}
            startIndex={viewerStart}
            onClose={closeViewer}
            onView={handleStatusView}
          />
        )}
      </div>
    </Suspense>
  );
}

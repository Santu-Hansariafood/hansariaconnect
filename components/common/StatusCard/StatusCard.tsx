"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Eye, Play } from "lucide-react";

import { useAvatar } from "@/hooks/statuscard/useAvatar";
import { useTimeAgo } from "@/hooks/statuscard/useTimeAgo";

type Theme = {
  textSize?: string;
};

type Status = {
  avatar: string;
  user: string;
  type: "image" | "video";
  timestamp: string | number | Date;
  views: number;
  hasUnviewed?: boolean;
  statusCount?: number;
  showViews?: boolean;
};

type StatusCardProps = {
  status: Status;
  theme: Theme;
};

const StatusCard: React.FC<StatusCardProps> = ({ status, theme }) => {
  const avatarSrc = useAvatar(status.avatar);
  const timeAgo = useTimeAgo(status.timestamp);

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 transition-colors hover:bg-gray-100 dark:bg-slate-800 dark:hover:bg-slate-700 sm:gap-4 sm:p-4"
    >
      <div className="relative">
        <div
          className={`h-14 w-14 rounded-full p-[3px] ${
            status.hasUnviewed === false
              ? "bg-slate-300 dark:bg-slate-600"
              : "bg-gradient-to-tr from-emerald-500 to-teal-500"
          }`}
        >
          <div className="h-full w-full overflow-hidden rounded-full border-2 border-white dark:border-slate-800">
            <Image
              src={avatarSrc}
              alt={status.user}
              width={56}
              height={56}
              className="h-full w-full object-cover"
            />
          </div>
        </div>

        {status.type === "video" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-6 h-6 bg-white/90 rounded-full flex items-center justify-center shadow">
              <Play className="w-3 h-3 text-gray-800" />
            </div>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <h3 className={`font-semibold text-gray-800 dark:text-slate-100 ${theme.textSize || ""}`}>
          {status.user}
        </h3>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {status.statusCount && status.statusCount > 1
            ? `${status.statusCount} updates - ${timeAgo}`
            : timeAgo}
        </p>
      </div>

      {status.showViews !== false && (
        <div className="flex items-center gap-1 text-gray-500 dark:text-slate-400">
          <Eye className="w-4 h-4" />
          <span className="text-sm">{status.views}</span>
        </div>
      )}
    </motion.div>
  );
};

export default StatusCard;

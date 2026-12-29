"use client";

import { useState } from "react";

export interface AdminUserPermissions {
  contacts: boolean;
  groups: boolean;
  status: boolean;
  attachments: boolean;
}

export interface AdminDirectoryUser {
  id: string;
  mobile: string;
  name: string;
  email: string;
  sex: string;
  dateOfBirth: string | null;
  termsAccepted: boolean;
  lastLoginIp: string;
  lastLoginAt: string | null;
  createdAt: string | null;
  about: string;
  avatar: string;
  permissions: AdminUserPermissions;
}

export interface AdminUserPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface AdminUsersPanelProps {
  users: AdminDirectoryUser[];
  pagination: AdminUserPagination;
  refreshing: boolean;
  savingId: string | null;
  selectedUser: AdminDirectoryUser | null;
  setSelectedUser: (user: AdminDirectoryUser | null) => void;
  onRegisterAccounts: () => void;
  onRegisterSingleAccount: () => void;
  onPageChange: (page: number) => void;
  onSavePermissions: (id: string, permissions: AdminUserPermissions) => void;
}

export default function AdminUsersPanel({
  users,
  pagination,
  refreshing,
  savingId,
  selectedUser,
  setSelectedUser,
  onRegisterAccounts,
  onRegisterSingleAccount,
  onPageChange,
  onSavePermissions,
}: AdminUsersPanelProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100">
            Platform user directory
          </h2>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {pagination.total} total users across the platform, 100 per page
          </p>
        </div>
        <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
          <div className="grid gap-2 sm:flex">
            <button
              onClick={onRegisterSingleAccount}
              className="min-h-11 rounded-xl border border-blue-600 px-4 py-2 text-sm text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-900/30"
            >
              Register single account
            </button>
            <button
              onClick={onRegisterAccounts}
              className="min-h-11 rounded-xl bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
            >
              Register multiple accounts
            </button>
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <button
              onClick={() => onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1 || refreshing}
              className="min-h-11 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Previous
            </button>
            <span className="whitespace-nowrap text-center text-sm text-gray-600 dark:text-slate-400">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              onClick={() => onPageChange(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || refreshing}
              className="min-h-11 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Next
            </button>
          </div>
        </div>
      </div>
      <div className="space-y-2 sm:space-y-0 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-gray-200 sm:bg-white sm:shadow-sm dark:sm:border-slate-700 dark:sm:bg-slate-900">
        <div className="hidden grid-cols-12 gap-3 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-600 sm:grid dark:bg-slate-800 dark:text-slate-400">
          <div className="col-span-3">User</div>
          <div className="col-span-2 text-center">Contacts</div>
          <div className="col-span-2 text-center">Groups</div>
          <div className="col-span-2 text-center">Status</div>
          <div className="col-span-2 text-center">Attachments</div>
          <div className="col-span-1 text-center">Save</div>
        </div>
        {users.map((user) => (
          <UserRow
            key={`${user.id}-${Number(user.permissions.contacts)}-${Number(user.permissions.groups)}-${Number(user.permissions.status)}-${Number(user.permissions.attachments)}`}
            user={user}
            onSave={(permissions) => onSavePermissions(user.id, permissions)}
            saving={savingId === user.id}
            onView={() => setSelectedUser(user)}
          />
        ))}
        {users.length === 0 && (
          <div className="px-4 py-8 text-center text-gray-500 dark:text-slate-400">
            No users found.
          </div>
        )}
      </div>
      {selectedUser && (
        <UserDetails
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </div>
  );
}

function UserRow({
  user,
  onSave,
  saving,
  onView,
}: {
  user: AdminDirectoryUser;
  onSave: (permissions: AdminUserPermissions) => void;
  saving: boolean;
  onView: () => void;
}) {
  const [contacts, setContacts] = useState(user.permissions.contacts);
  const [groups, setGroups] = useState(user.permissions.groups);
  const [status, setStatus] = useState(user.permissions.status);
  const [attachments, setAttachments] = useState(user.permissions.attachments);

  return (
    <div className="grid grid-cols-2 items-center gap-x-3 gap-y-4 rounded-2xl border border-gray-200 bg-white px-4 py-4 shadow-sm sm:grid-cols-12 sm:gap-3 sm:rounded-none sm:border-0 sm:border-t sm:py-3 sm:shadow-none dark:border-slate-700 dark:bg-slate-900 sm:dark:border-slate-800">
      <div className="col-span-2 min-w-0 sm:col-span-3">
        <button
          onClick={onView}
          className="max-w-full truncate text-left font-medium text-emerald-700 hover:underline dark:text-emerald-300"
        >
          {user.name || user.mobile}
        </button>
        <div className="text-xs text-gray-500 dark:text-slate-400">{user.mobile}</div>
      </div>
      <PermissionToggle
        label="Contacts"
        user={user}
        checked={contacts}
        onChange={setContacts}
        className="sm:col-span-2"
      />
      <PermissionToggle
        label="Groups"
        user={user}
        checked={groups}
        onChange={setGroups}
        className="sm:col-span-2"
      />
      <PermissionToggle
        label="Status"
        user={user}
        checked={status}
        onChange={setStatus}
        className="sm:col-span-2"
      />
      <PermissionToggle
        label="Attachments"
        user={user}
        checked={attachments}
        onChange={setAttachments}
        className="sm:col-span-2"
      />
      <div className="col-span-2 sm:col-span-1">
        <button
          onClick={() => onSave({ contacts, groups, status, attachments })}
          disabled={saving}
          className="min-h-11 w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-700 disabled:opacity-60 sm:min-h-0 sm:py-1"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );
}

function PermissionToggle({
  label,
  user,
  checked,
  onChange,
  className,
}: {
  label: string;
  user: AdminDirectoryUser;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className: string;
}) {
  return (
    <label
      className={`flex min-h-11 items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 text-xs font-medium text-slate-700 sm:min-h-0 sm:justify-center sm:bg-transparent sm:p-0 sm:text-sm dark:bg-slate-800 sm:dark:bg-transparent dark:text-slate-300 ${className}`}
    >
      <span className="sm:hidden">{label}</span>
      <input
        aria-label={`${label} permission for ${user.name || user.mobile}`}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function UserDetails({
  user,
  onClose,
}: {
  user: AdminDirectoryUser;
  onClose: () => void;
}) {
  const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleString() : "Not available";

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white dark:bg-slate-950">
      <div className="mx-auto min-h-full w-full max-w-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-8">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-xl font-bold text-gray-900 dark:text-slate-100">User details</h3>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-100"
            aria-label="Close user details"
          >
            Close
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <Detail label="Name" value={user.name || "Not available"} />
          <Detail label="Mobile" value={user.mobile} />
          <Detail label="Email" value={user.email || "Not available"} />
          <Detail label="Gender" value={user.sex || "Not available"} />
          <Detail label="Date of birth" value={formatDate(user.dateOfBirth)} />
          <Detail
            label="Terms accepted"
            value={user.termsAccepted ? "Yes" : "No"}
          />
          <Detail label="Created" value={formatDate(user.createdAt)} />
          <Detail label="Last login" value={formatDate(user.lastLoginAt)} />
          <Detail
            label="Last login IP"
            value={user.lastLoginIp || "Not available"}
          />
          <Detail label="About" value={user.about || "Not available"} />
        </div>
        <button
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-gray-900 px-4 py-2 text-white hover:bg-gray-700"
        >
          Close
        </button>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-slate-400">
        {label}
      </div>
      <div className="break-words text-gray-900 dark:text-slate-100">{value}</div>
    </div>
  );
}

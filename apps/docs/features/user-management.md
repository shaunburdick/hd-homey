# User Management

Manage user accounts and control access to HD Homey with role-based permissions.

## Overview

HD Homey supports two user roles:

| Role | Permissions |
|------|-------------|
| **Admin** | Full access - manage tuners, channels, users, and settings |
| **Viewer** | Read-only - browse and watch channels only |

## User Roles Explained

### Administrator
Full system access including:
- Add/edit/delete tuners
- Manage user accounts
- Change application settings
- Regenerate stream secrets
- View all features

### Viewer
Limited to content consumption:
- Browse channels
- Watch streams
- Change own password
- View tuner/channel information

::: tip First User
The first account created during initial setup automatically becomes an administrator.
:::

## Managing Users

### Creating Users

**Manual Creation** (Admin only):

1. Navigate to **Settings → User Management → Add User** (admins only)
2. Fill in user details:
   - Name (display name)
   - Username (login credential)
   - Password (minimum 8 characters)
   - Role (Admin or Viewer)
3. Click **"Add User"**

**Via Invitation** (Recommended):

See [User Invitations](/features/user-invitations) for the secure invitation link method.

### Viewing Users

Navigate to **Settings → User Management** to see all accounts:

**Display Information**:
- Name and username
- Role (Admin/Viewer)
- Account status (Active/Inactive)
- Creation date

### Editing Users

Admins can modify existing user accounts:

1. Navigate to **Settings → User Management**
2. Open the user and click **Edit**
3. Update only what the form offers:
   - **Display Name**
   - **Active** status (checkbox)
   - **New Password** (optional — see below)
4. Click **"Update User"**

::: warning What Admins Cannot Edit
**Username and Role are not editable after creation** — there is no username or role field in the edit form. Role is chosen when the account is created (or when the invitation is generated). If a role truly must change, that currently means creating a new account with the correct role.
:::

### Deactivating Users

Temporarily disable access without deleting accounts:

1. Navigate to **Settings → User Management**
2. Edit the user
3. Clear **Active**
4. Save changes

Inactive users cannot sign in, but their account data is preserved and the account can be re-activated the same way. This is different from **Delete**, which soft-deletes the account (`deleted_at` set) — the row and its history remain in the database, but the account is gone from normal use. Both actions are on the user's management page; prefer Inactive when you may need the account back.

## Password Management

### User Password Changes

Any user can change their own password:

1. Navigate to **Profile** in the main navigation
2. Enter current password
3. Enter new password (8+ characters)
4. Confirm new password
5. Click **"Change Password"**

### Admin Password Reset (via Edit User)

An admin **can** set a new password for any user from that user's Edit form: enter a value in **New Password** (leave it blank to keep the current password) and save. The admin does not need the user's old password. Tell the user their new password over a secure channel and have them change it again from **Profile** afterwards.

Separately, each user can always change their own password from **Profile** by entering their current password plus a new one (minimum 8 characters).

## Security Best Practices

### Strong Passwords

Require users to use strong passwords:
- Minimum 8 characters (enforced)
- Mix of letters, numbers, symbols (recommended)
- No common passwords (not enforced - user responsibility)

### Regular Reviews

Periodically review user accounts:
- Deactivate unused accounts
- Verify role assignments are appropriate
- Remove ex-users promptly

### Admin Account Protection

- Use strong, unique passwords for admin accounts
- Limit number of admin accounts to essential personnel
- Don't share admin credentials

## Troubleshooting

### Cannot Create User

**Common Issues**:
- Username already exists (must be unique)
- Password too short (8 characters minimum)
- Not signed in as admin
- Form validation errors

### User Cannot Sign In

**Check**:
- Account is Active (not Inactive)
- Username spelled correctly
- Password is correct (case-sensitive)
- `AUTH_SECRET` environment variable set correctly

### Username or Role Is Wrong

Usernames and roles cannot be edited after creation (see "What Admins Cannot Edit" above). Create a new account with the correct username/role, move the user over, and deactivate or delete the old account. Existing signed-in users pick up profile changes after signing out and back in.

### Playlist Keys

Each user has a long-lived M3U playlist key (see [Stream Security](/features/stream-security)). On a user's management page, admins also get a **force-rotate** action for that user's playlist key — it immediately invalidates the old key in every player, without revealing the new one. The owner then retrieves the replacement from the Playlist Key section of their own profile page.

## Next Steps

- **[User Invitations](/features/user-invitations)** - Secure invitation link system
- **[Quick Start Guide](/getting-started/quick-start)** - Initial admin account creation
- **[Stream Security](/features/stream-security)** - Understanding access control

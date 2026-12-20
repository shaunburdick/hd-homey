import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/actions/playlist-keys', () => ({
    rotateMyPlaylistKey: vi.fn(),
}));

import PlaylistKeyManager from './playlist-key-manager';

describe('PlaylistKeyManager', () => {
    it('shows the signed-in owner their playlist key and rotation action', () => {
        render(<PlaylistKeyManager initialKey="owner-playlist-key" />);

        expect(screen.getByLabelText('Playlist key').textContent).toContain('owner-playlist-key');
        expect(screen.getByRole('button', { name: 'Rotate Playlist Key' })).toBeDefined();
    });
});

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConfidenceBadge, StatusBadge } from '../components/StatusBadge';
import { LandingPage } from '../pages/LandingPage';

describe('Frontend Core Components', () => {
  it('renders ConfidenceBadge and StatusBadge labels', () => {
    render(
      <div>
        <ConfidenceBadge label="high_compatibility" />
        <StatusBadge status="verification_passed" />
      </div>
    );
    expect(screen.getByText('High Compatibility')).toBeDefined();
    expect(screen.getByText('verification passed')).toBeDefined();
  });

  it('renders LandingPage immediately without login', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Find it\. Verify it\. Bring it home\./i)).toBeDefined();
    expect(screen.getByText(/Try Live Demo/i)).toBeDefined();
    expect(screen.queryByText(/Sign in/i)).toBeNull();
  });
});

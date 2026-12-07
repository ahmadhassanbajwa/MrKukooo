import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StaffLogin from './StaffLogin';
import * as supabaseMod from '../supabase';

vi.mock('../supabase', () => ({
  authenticateStaff: vi.fn(),
  isSupabaseConfigured: vi.fn(() => true),
  signOutStaff: vi.fn()
}));

describe('StaffLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login form correctly', () => {
    render(<StaffLogin onLogin={() => {}} navigateToHome={() => {}} />);
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('shows error when fields are empty', async () => {
    render(<StaffLogin onLogin={() => {}} navigateToHome={() => {}} />);
    
    const loginBtn = screen.getByRole('button', { name: /Sign In/i });
    fireEvent.click(loginBtn);
    
    expect(screen.getByText('Both fields are required.')).toBeInTheDocument();
  });

  it.each([
    ['manager', 'Manager CMS'],
    ['employee', 'Employee Kitchen'],
  ])('fills %s credentials', (role, roleTab) => {
    render(<StaffLogin onLogin={() => {}} navigateToHome={() => {}} />);

    if (role !== 'manager') {
      fireEvent.click(screen.getByRole('button', { name: roleTab }));
    }

    fireEvent.click(screen.getByRole('button', { name: `Fill ${role} credentials` }));

    expect(screen.getByPlaceholderText(/username or email/i)).toHaveValue(role);
    expect(screen.getByPlaceholderText(/••••••••/i)).toHaveValue(role);
  });

  it('calls authenticateStaff and onLogin on success', async () => {
    const mockOnLogin = vi.fn();
    supabaseMod.authenticateStaff.mockResolvedValueOnce({ role: 'manager' });

    render(<StaffLogin onLogin={mockOnLogin} navigateToHome={() => {}} />);
    
    const loginIdInput = screen.getByPlaceholderText(/manager/i);
    const passwordInput = screen.getByPlaceholderText(/••••••••/i);
    
    fireEvent.change(loginIdInput, { target: { value: 'manager' } });
    fireEvent.change(passwordInput, { target: { value: 'manager' } });
    
    // Default role is 'manager', so we just click Login
    const loginBtn = screen.getByRole('button', { name: /Sign In/i });
    fireEvent.click(loginBtn);
    
    await waitFor(() => {
      expect(supabaseMod.authenticateStaff).toHaveBeenCalledWith('manager', 'manager');
      expect(mockOnLogin).toHaveBeenCalledWith('manager');
    });
  });

  it('shows error when authenticateStaff fails', async () => {
    const mockOnLogin = vi.fn();
    supabaseMod.authenticateStaff.mockRejectedValueOnce(new Error('Invalid credentials'));

    render(<StaffLogin onLogin={mockOnLogin} navigateToHome={() => {}} />);
    
    const loginIdInput = screen.getByPlaceholderText(/manager/i);
    const passwordInput = screen.getByPlaceholderText(/••••••••/i);
    
    fireEvent.change(loginIdInput, { target: { value: 'bad_user' } });
    fireEvent.change(passwordInput, { target: { value: 'bad_pass' } });
    
    const loginBtn = screen.getByRole('button', { name: /Sign In/i });
    fireEvent.click(loginBtn);
    
    await waitFor(() => {
      expect(screen.getByText('Invalid credentials')).toBeInTheDocument();
      expect(mockOnLogin).not.toHaveBeenCalled();
    });
  });
});

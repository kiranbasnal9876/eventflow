import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';

describe('LoginComponent', () => {
  const demoAccountsMock = {
    success: true,
    data: {
      enabled: true,
      accounts: [
        { role: 'admin' as const, label: 'Demo Admin', name: 'Alex Mercer', email: 'admin@eventflow.dev' },
        { role: 'user' as const, label: 'Demo Developer', name: 'Maya Lin', email: 'developer@eventflow.dev' },
      ],
    },
  };

  let authServiceSpy: {
    getDemoAccounts: ReturnType<typeof vi.fn>;
    demoLogin: ReturnType<typeof vi.fn>;
    login: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    authServiceSpy = {
      getDemoAccounts: vi.fn().mockReturnValue(of(demoAccountsMock)),
      demoLogin: vi.fn().mockReturnValue(
        of({
          success: true,
          data: {
            user: { id: 1, name: 'Alex Mercer', email: 'admin@eventflow.dev', role: 'admin' },
            token: 'mock-jwt-token',
          },
        })
      ),
      login: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([{ path: 'dashboard', component: LoginComponent }]),
        { provide: AuthService, useValue: authServiceSpy },
      ],
    }).compileComponents();
  });

  it('should render quick demo access buttons from API metadata', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('Quick Demo Access');
    expect(text).toContain('Demo Admin');
    expect(text).toContain('admin@eventflow.dev');
    expect(text).toContain('Demo Developer');
    expect(text).toContain('developer@eventflow.dev');
  });

  it('should invoke demoLogin when a demo account button is clicked', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    );
    const adminBtn = buttons.find((b) => b.textContent?.includes('Demo Admin'));
    expect(adminBtn).toBeTruthy();

    adminBtn?.click();
    expect(authServiceSpy.demoLogin).toHaveBeenCalledWith('admin');
  });
});

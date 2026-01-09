import { Link, type LinkProps } from "react-router";

// NavLink with view transitions enabled by default
export function NavLink(props: LinkProps & React.RefAttributes<HTMLAnchorElement>) {
  return <Link viewTransition {...props} />;
}

interface LayoutProps {
  children: React.ReactNode;
  showNav?: boolean;
  rightContent?: React.ReactNode;
}

export function Layout({ children, showNav = true, rightContent }: LayoutProps) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {showNav && (
        <nav className="border-b border-border bg-card view-transition-header">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <Link
                to="/dashboard"
                viewTransition
                className="font-serif text-xl font-semibold text-foreground"
              >
                Museo.
              </Link>
              {rightContent}
            </div>
          </div>
        </nav>
      )}
      <div className="flex-1 view-transition-content">
        {children}
      </div>
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="mb-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            {title}
          </h1>
          {description && (
            <p className="text-muted-foreground max-w-2xl">{description}</p>
          )}
        </div>
        {actions && <div className="flex gap-2">{actions}</div>}
      </div>
    </div>
  );
}

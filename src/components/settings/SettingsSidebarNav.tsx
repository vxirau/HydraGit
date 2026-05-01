import type { ReactNode } from "react";
import {
  GeneralSettingsIcon,
  ImportSettingsIcon,
  IntegrationsSettingsIcon,
  ProfilesSettingsIcon,
  SshSettingsIcon,
} from "./SettingsIcons";
import type { SettingsSection } from "./settingsShared";

interface SettingsSidebarNavProps {
  activeSection: SettingsSection;
  onSelectSection: (section: SettingsSection) => void;
}

export function SettingsSidebarNav({
  activeSection,
  onSelectSection,
}: SettingsSidebarNavProps) {
  return (
    <aside className="settingsSidebar">
      <div className="settingsSidebarHeader">
        <div className="sectionTitle">Settings</div>
        <h2>HydraGit</h2>
        <p>Profiles, Git behavior, providers, and migration.</p>
      </div>

      <div className="settingsNavGroup">
        <span className="settingsNavGroupLabel">App</span>
        <NavButton
          active={activeSection === "general"}
          icon={<GeneralSettingsIcon />}
          title="General"
          description="Fetch, graph, tabs"
          onClick={() => onSelectSection("general")}
        />
      </div>

      <div className="settingsNavGroup">
        <span className="settingsNavGroupLabel">Identity</span>
        <NavButton
          active={activeSection === "profiles"}
          icon={<ProfilesSettingsIcon />}
          title="Profiles"
          description="Authors and workspaces"
          onClick={() => onSelectSection("profiles")}
        />
        <NavButton
          active={activeSection === "ssh"}
          icon={<SshSettingsIcon />}
          title="SSH"
          description="Keys and agent behavior"
          onClick={() => onSelectSection("ssh")}
        />
      </div>

      <div className="settingsNavGroup">
        <span className="settingsNavGroupLabel">Services</span>
        <NavButton
          active={activeSection === "integrations"}
          icon={<IntegrationsSettingsIcon />}
          title="Integrations"
          description="Git hosts and trackers"
          onClick={() => onSelectSection("integrations")}
        />
        <NavButton
          active={activeSection === "import"}
          icon={<ImportSettingsIcon />}
          title="Import"
          description="GitKraken migration"
          onClick={() => onSelectSection("import")}
        />
      </div>
    </aside>
  );
}

function NavButton({
  active,
  icon,
  title,
  description,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`settingsNavItem ${active ? "isActive" : ""}`}
      type="button"
      onClick={onClick}
    >
      <span className="settingsNavLead">
        {icon}
        <span>
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
      </span>
    </button>
  );
}

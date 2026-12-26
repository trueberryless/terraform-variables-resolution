use std::{env, fs};

use zed_extension_api::{
    self as zed, LanguageServerId, LanguageServerInstallationStatus, Result,
    settings::{CommandSettings, LspSettings},
};

const PACKAGE_NAME: &str = "terraform-variables-language-server";
const SERVER_PATH: &str = "node_modules/terraform-variables-language-server/dist/cli.mjs";

struct TerraformVariablesExtension;

impl zed::Extension for TerraformVariablesExtension {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let settings = LspSettings::for_worktree(language_server_id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.binary);
        if let Some(command) = settings.and_then(custom_command) {
            return Ok(command);
        }
        if let Some(command) = worktree.which(PACKAGE_NAME) {
            return Ok(zed::Command {
                command,
                args: Vec::new(),
                env: worktree.shell_env(),
            });
        }

        install_server(language_server_id)?;
        let directory = env::current_dir().map_err(|error| error.to_string())?;
        Ok(zed::Command {
            command: zed::node_binary_path()?,
            args: vec![directory.join(SERVER_PATH).to_string_lossy().into_owned()],
            env: Vec::new(),
        })
    }
}

fn custom_command(settings: CommandSettings) -> Option<zed::Command> {
    Some(zed::Command {
        command: settings.path?,
        args: settings.arguments.unwrap_or_default(),
        env: settings.env.unwrap_or_default().into_iter().collect(),
    })
}

/// Installs the latest server. An installed version keeps working while npm is unreachable.
fn install_server(language_server_id: &LanguageServerId) -> Result<()> {
    zed::set_language_server_installation_status(
        language_server_id,
        &LanguageServerInstallationStatus::CheckingForUpdate,
    );

    let result = zed::npm_package_latest_version(PACKAGE_NAME).and_then(|version| {
        if zed::npm_package_installed_version(PACKAGE_NAME)?.as_ref() == Some(&version) {
            return Ok(());
        }
        zed::set_language_server_installation_status(
            language_server_id,
            &LanguageServerInstallationStatus::Downloading,
        );
        zed::npm_install_package(PACKAGE_NAME, &version)
    });

    match result {
        Err(error) if !fs::exists(SERVER_PATH).unwrap_or(false) => Err(error),
        _ => Ok(()),
    }
}

zed::register_extension!(TerraformVariablesExtension);

use std::path::{Path, PathBuf};
use unicode_normalization::char::is_combining_mark;
use unicode_normalization::UnicodeNormalization;

/// Sanitizes a filename stem:
/// - Strips diacritics/accents (NFD decomposition + drop combining marks)
/// - Replaces whitespace with `_`
/// - Removes characters outside `[A-Za-z0-9_-]`
/// - Collapses repeated `_` and trims leading/trailing `_` or `-`
/// - Falls back to `"corte"` if the result would be empty
pub fn sanitize_filename(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_was_underscore = false;

    for ch in input.nfd() {
        if is_combining_mark(ch) {
            continue;
        }
        if ch.is_ascii_alphanumeric() || ch == '-' {
            out.push(ch);
            last_was_underscore = false;
        } else if ch.is_whitespace() || ch == '_' {
            if !last_was_underscore && !out.is_empty() {
                out.push('_');
                last_was_underscore = true;
            }
        }
        // Any other invalid/special character is dropped.
    }

    let trimmed = out.trim_matches(|c| c == '_' || c == '-');
    if trimmed.is_empty() {
        "corte".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Renders an output filename stem using an optional user template.
/// Supported placeholders (PT and EN):
/// - `{nome}` / `{name}`: sanitized base name
/// - `{indice}` / `{index}`: 3-digit zero-padded index (`001`)
/// - `{linha}` / `{row}`: 2-digit zero-padded row (`01`)
/// - `{coluna}` / `{col}`: 2-digit zero-padded column (`01`)
/// - `{largura}` / `{width}`: crop width in pixels
/// - `{altura}` / `{height}`: crop height in pixels
pub fn render_name_template(
    pattern: Option<&str>,
    base_name: &str,
    index: Option<u32>,
    row: Option<u32>,
    col: Option<u32>,
    width: u32,
    height: u32,
) -> String {
    let clean_base = sanitize_filename(base_name);
    let trimmed = pattern.map(str::trim).filter(|s| !s.is_empty());

    let Some(tpl) = trimmed else {
        return match index {
            Some(idx) => format!("{clean_base}_{idx:03}"),
            None => clean_base,
        };
    };

    let has_index_token = tpl.contains("{indice}")
        || tpl.contains("{index}")
        || tpl.contains("{linha}")
        || tpl.contains("{row}")
        || tpl.contains("{coluna}")
        || tpl.contains("{col}");

    let idx_str = format!("{:03}", index.unwrap_or(1));
    let row_str = format!("{:02}", row.unwrap_or(1));
    let col_str = format!("{:02}", col.unwrap_or(1));
    let w_str = width.to_string();
    let h_str = height.to_string();

    let mut rendered = tpl
        .replace("{nome}", &clean_base)
        .replace("{name}", &clean_base)
        .replace("{indice}", &idx_str)
        .replace("{index}", &idx_str)
        .replace("{linha}", &row_str)
        .replace("{row}", &row_str)
        .replace("{coluna}", &col_str)
        .replace("{col}", &col_str)
        .replace("{largura}", &w_str)
        .replace("{width}", &w_str)
        .replace("{altura}", &h_str)
        .replace("{height}", &h_str);

    if let Some(idx) = index {
        if !has_index_token {
            rendered.push_str(&format!("_{idx:03}"));
        }
    }

    sanitize_filename(&rendered)
}

/// Resolves an output path inside `output_dir` that never overwrites an existing file
/// and never equals `source_path`.
pub fn resolve_unique_path(
    output_dir: &Path,
    base_name: &str,
    ext: &str,
    source_path: Option<&Path>,
) -> PathBuf {
    let stem = sanitize_filename(base_name);
    let ext_clean = ext.trim_start_matches('.');
    let canonical_source = source_path.and_then(|p| p.canonicalize().ok());

    let is_taken = |candidate: &Path| -> bool {
        if candidate.exists() {
            return true;
        }
        if let Some(ref src) = canonical_source {
            if let Ok(cand_canon) = candidate.canonicalize() {
                if &cand_canon == src {
                    return true;
                }
            }
        }
        false
    };

    let first = output_dir.join(format!("{stem}.{ext_clean}"));
    if !is_taken(&first) {
        return first;
    }

    let mut index: u32 = 1;
    loop {
        let candidate = output_dir.join(format!("{stem}_{index:03}.{ext_clean}"));
        if !is_taken(&candidate) {
            return candidate;
        }
        index += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn sanitizes_accents_spaces_and_invalid_chars() {
        assert_eq!(
            sanitize_filename("Foto Café (Férias) 2026!"),
            "Foto_Cafe_Ferias_2026"
        );
        assert_eq!(sanitize_filename("ação coração: teste/1*2?"), "acao_coracao_teste12");
        assert_eq!(sanitize_filename("   múltiplos   espaços   "), "multiplos_espacos");
        assert_eq!(sanitize_filename("sprite-heroi_01"), "sprite-heroi_01");
        assert_eq!(sanitize_filename("!!!@@@###"), "corte");
        assert_eq!(sanitize_filename(""), "corte");
    }

    #[test]
    fn never_overwrites_existing_files() {
        let dir = tempdir().unwrap();
        let p1 = resolve_unique_path(dir.path(), "Café Imagem", "png", None);
        assert_eq!(p1.file_name().unwrap(), "Cafe_Imagem.png");
        fs::write(&p1, b"first").unwrap();

        let p2 = resolve_unique_path(dir.path(), "Café Imagem", "png", None);
        assert_eq!(p2.file_name().unwrap(), "Cafe_Imagem_001.png");
        fs::write(&p2, b"second").unwrap();

        let p3 = resolve_unique_path(dir.path(), "Café Imagem", "png", None);
        assert_eq!(p3.file_name().unwrap(), "Cafe_Imagem_002.png");
    }

    #[test]
    fn renders_name_templates_with_placeholders_and_auto_index() {
        assert_eq!(
            render_name_template(Some("{nome}_{largura}x{altura}"), "Herói", None, None, None, 64, 32),
            "Heroi_64x32"
        );
        assert_eq!(
            render_name_template(Some("{nome}_{linha}_{coluna}"), "folha", Some(3), Some(2), Some(4), 16, 16),
            "folha_02_04"
        );
        assert_eq!(
            render_name_template(Some("{nome}_{indice}"), "corte", Some(5), None, None, 100, 100),
            "corte_005"
        );
        // When exporting multiple items without index placeholder, auto-appends index
        assert_eq!(
            render_name_template(Some("{nome}"), "corte", Some(2), None, None, 100, 100),
            "corte_002"
        );
    }
}

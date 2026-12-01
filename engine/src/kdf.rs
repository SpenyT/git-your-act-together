//! Turns a passphrase into a 32-byte key with Argon2id (memory-hard, so a stolen database is
//! costly to guess against). Used by the optional end-to-end encryption; the field encryption
//! itself stays on the browser's native WebCrypto.

use argon2::{Algorithm, Argon2, Params, Version};

pub const KEY_LEN: usize = 32;

/// Argon2id v1.3 over `passphrase` and `salt`. `m_kib` is the memory in KiB, `t` the passes, `p` the lanes.
pub fn derive(passphrase: &[u8], salt: &[u8], m_kib: u32, t: u32, p: u32) -> Result<[u8; KEY_LEN], String> {
    let params = Params::new(m_kib, t, p, Some(KEY_LEN)).map_err(|e| e.to_string())?;
    let mut key = [0u8; KEY_LEN];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(passphrase, salt, &mut key)
        .map_err(|e| e.to_string())?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;
    use argon2::{AssociatedData, ParamsBuilder};

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    /// RFC 9106 §5.3, the official Argon2id test vector (it also uses a secret and associated data).
    #[test]
    fn matches_the_rfc_9106_vector() {
        let params = ParamsBuilder::new()
            .m_cost(32)
            .t_cost(3)
            .p_cost(4)
            .data(AssociatedData::new(&[4u8; 12]).unwrap())
            .output_len(32)
            .build()
            .unwrap();
        let mut tag = [0u8; 32];
        Argon2::new_with_secret(&[3u8; 8], Algorithm::Argon2id, Version::V0x13, params)
            .unwrap()
            .hash_password_into(&[1u8; 32], &[2u8; 16], &mut tag)
            .unwrap();
        assert_eq!(hex(&tag), "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659");
    }

    #[test]
    fn is_deterministic_and_depends_on_passphrase_and_salt() {
        let a = derive(b"correct horse", b"saltsaltsaltsalt", 64, 1, 1).unwrap();
        assert_eq!(a, derive(b"correct horse", b"saltsaltsaltsalt", 64, 1, 1).unwrap());
        assert_ne!(a, derive(b"correct horsf", b"saltsaltsaltsalt", 64, 1, 1).unwrap());
        assert_ne!(a, derive(b"correct horse", b"saltsaltsaltsalu", 64, 1, 1).unwrap());
    }

    #[test]
    fn rejects_a_salt_that_is_too_short() {
        assert!(derive(b"x", b"short", 64, 1, 1).is_err());
    }
}

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { fmt } from '../generated/copy';
import { fixtures } from '../generated/fixtures';
import type { Gender, Offer, Seek } from '../generated/fixtures';
import type { ProfileUpdate } from '../live/api';
import { colors, fontFamily, fontSize, radii, space } from '../theme/theme';

import { Button } from './Button';
import { Chip } from './Chip';

/**
 * Onboarding de una cuenta real. Lo mínimo para publicar el perfil: nombre,
 * género, un "busco" y un "ofrezco". Estado, bio e Instagram son opcionales.
 *
 * No hay "saltar": el perfil nace con `onboarding_pending` y discovery lo
 * excluye hasta que esto se complete. Publicar un perfil vacío sería mostrarte
 * sin decir para qué estás.
 */
export function OnboardingScreen({
  initialNickname,
  busy,
  error,
  onSubmit,
}: {
  initialNickname: string;
  busy: boolean;
  error: string | null;
  onSubmit: (patch: ProfileUpdate) => void;
}) {
  const [nickname, setNickname] = useState(initialNickname);
  const [statusText, setStatusText] = useState('');
  const [bioText, setBioText] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [seeks, setSeeks] = useState<Seek[]>(['coffee']);
  const [offers, setOffers] = useState<Offer[]>(['design']);

  const valid =
    nickname.trim().length > 0 && gender !== null && seeks.length > 0 && offers.length > 0;

  const toggle = <T extends string>(list: readonly T[], value: T): T[] => {
    if (list.includes(value)) return list.filter((item) => item !== value);
    if (list.length >= 3) return [...list];
    return [...list, value];
  };

  const submit = (): void => {
    if (!valid || busy) return;
    onSubmit({
      nickname: nickname.trim(),
      ...(statusText.trim() === '' ? {} : { statusText: statusText.trim() }),
      ...(bioText.trim() === '' ? {} : { bioText: bioText.trim() }),
      ...(instagramHandle.trim() === '' ? {} : { instagramHandle: instagramHandle.trim() }),
      gender: gender as Gender,
      seeks,
      offers,
      completeOnboarding: true,
    });
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Completá tu perfil</Text>
      <Text style={styles.subtitle}>
        Dos campos son los importantes: qué buscás y qué ofrecés. Eso es lo que ve alguien cuando
        estás cerca.
      </Text>

      <Text style={styles.label}>Nombre</Text>
      <TextInput
        value={nickname}
        onChangeText={setNickname}
        placeholder="Cómo te llamás"
        placeholderTextColor={colors.muted}
        maxLength={40}
        style={styles.input}
        accessibilityLabel="Nombre"
      />

      <Text style={styles.label}>Género</Text>
      <View style={styles.chips}>
        {fixtures.filters.genders.map((value) => (
          <Chip
            key={value}
            label={fmt(`gender.${value}`)}
            selected={gender === value}
            onPress={() => setGender(value)}
          />
        ))}
      </View>

      <Text style={styles.label}>Busco (hasta 3)</Text>
      <View style={styles.chips}>
        {fixtures.intents.seeks.map((value) => (
          <Chip
            key={value}
            label={fmt(`seek.${value}`)}
            selected={seeks.includes(value)}
            onPress={() => setSeeks(toggle(seeks, value))}
          />
        ))}
      </View>

      <Text style={styles.label}>Ofrezco (hasta 3)</Text>
      <View style={styles.chips}>
        {fixtures.intents.offers.map((value) => (
          <Chip
            key={value}
            label={fmt(`offer.${value}`)}
            selected={offers.includes(value)}
            onPress={() => setOffers(toggle(offers, value))}
          />
        ))}
      </View>

      <Text style={styles.label}>Estado (opcional)</Text>
      <TextInput
        value={statusText}
        onChangeText={setStatusText}
        placeholder="Ej: trabajando en un café"
        placeholderTextColor={colors.muted}
        maxLength={80}
        style={styles.input}
        accessibilityLabel="Estado"
      />

      <Text style={styles.label}>Bio (opcional)</Text>
      <TextInput
        value={bioText}
        onChangeText={setBioText}
        placeholder="Contá algo de vos"
        placeholderTextColor={colors.muted}
        maxLength={280}
        multiline
        style={[styles.input, styles.multiline]}
        accessibilityLabel="Bio"
      />

      <Text style={styles.label}>Instagram (opcional)</Text>
      <TextInput
        value={instagramHandle}
        onChangeText={(value) => setInstagramHandle(value.replace(/^@/, '').toLowerCase())}
        placeholder="tu.usuario"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={30}
        style={styles.input}
        accessibilityLabel="Instagram"
      />

      {error === null ? null : <Text style={styles.error}>{error}</Text>}

      <View style={styles.actions}>
        <Button
          label={busy ? 'Publicando…' : 'Publicar mi perfil'}
          onPress={submit}
          disabled={!valid || busy}
          fullWidth
        />
      </View>
      <Text style={styles.hint}>
        Hasta que publiques, tu perfil no aparece en el radar de los demás.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: space[4],
    paddingBottom: space[4] * 2,
    gap: 6,
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[4],
    color: colors.text,
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    lineHeight: fontSize[1] * 1.5,
    color: colors.muted,
    marginBottom: space[2],
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[0],
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: space[2],
  },
  input: {
    minHeight: 44,
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: radii[1],
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[1],
    marginLeft: -2,
  },
  error: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    color: colors.danger,
    marginTop: space[1],
  },
  actions: {
    marginTop: space[3],
  },
  hint: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    color: colors.muted,
    textAlign: 'center',
    marginTop: space[1],
  },
});

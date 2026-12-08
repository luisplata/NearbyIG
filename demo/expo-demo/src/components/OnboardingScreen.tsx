import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { fmt } from '../generated/copy';
import { fixtures } from '../generated/fixtures';
import { prefsText } from '../live/prefsCopy';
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
export type InitialProfile = {
  nickname: string;
  statusText?: string;
  bioText?: string;
  gender?: Gender;
  seeks: Seek[];
  offers: Offer[];
  instagramHandle?: string;
};

export function OnboardingScreen({
  initial,
  mode = 'onboarding',
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: InitialProfile;
  mode?: 'onboarding' | 'edit';
  busy: boolean;
  error: string | null;
  onSubmit: (patch: ProfileUpdate) => void;
  onCancel?: () => void;
}) {
  const [nickname, setNickname] = useState(initial?.nickname ?? '');
  const [statusText, setStatusText] = useState(initial?.statusText ?? '');
  const [bioText, setBioText] = useState(initial?.bioText ?? '');
  const [instagramHandle, setInstagramHandle] = useState(initial?.instagramHandle ?? '');
  const [gender, setGender] = useState<Gender | null>(initial?.gender ?? null);
  const [seeks, setSeeks] = useState<Seek[]>(initial?.seeks ?? ['coffee']);
  const [offers, setOffers] = useState<Offer[]>(initial?.offers ?? ['design']);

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
      ...(mode === 'onboarding' ? { completeOnboarding: true } : {}),
    });
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>
        {mode === 'edit' ? prefsText('onboardingEditTitle') : prefsText('onboardingTitle')}
      </Text>
      <Text style={styles.subtitle}>{prefsText('onboardingSubtitle')}</Text>

      <Text style={styles.label}>{prefsText('fieldName')}</Text>
      <TextInput
        value={nickname}
        onChangeText={setNickname}
        placeholder={prefsText('placeholderName')}
        placeholderTextColor={colors.muted}
        maxLength={40}
        style={styles.input}
        accessibilityLabel={prefsText('a11yName')}
      />

      <Text style={styles.label}>{prefsText('fieldGender')}</Text>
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

      <Text style={styles.label}>{prefsText('fieldSeeks')}</Text>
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

      <Text style={styles.label}>{prefsText('fieldOffers')}</Text>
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

      <Text style={styles.label}>{prefsText('fieldStatus')}</Text>
      <TextInput
        value={statusText}
        onChangeText={setStatusText}
        placeholder={prefsText('placeholderStatus')}
        placeholderTextColor={colors.muted}
        maxLength={80}
        style={styles.input}
        accessibilityLabel={prefsText('a11yStatus')}
      />

      <Text style={styles.label}>{prefsText('fieldBio')}</Text>
      <TextInput
        value={bioText}
        onChangeText={setBioText}
        placeholder={prefsText('placeholderBio')}
        placeholderTextColor={colors.muted}
        maxLength={280}
        multiline
        style={[styles.input, styles.multiline]}
        accessibilityLabel={prefsText('a11yBio')}
      />

      <Text style={styles.label}>{prefsText('fieldInstagram')}</Text>
      <TextInput
        value={instagramHandle}
        onChangeText={(value) => setInstagramHandle(value.replace(/^@/, '').toLowerCase())}
        placeholder={prefsText('placeholderInstagram')}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={30}
        style={styles.input}
        accessibilityLabel={prefsText('a11yInstagram')}
      />

      {error === null ? null : <Text style={styles.error}>{error}</Text>}

      <View style={styles.actions}>
        <Button
          label={
            busy
              ? prefsText('saving')
              : mode === 'edit'
                ? prefsText('saveChanges')
                : prefsText('publishProfile')
          }
          onPress={submit}
          disabled={!valid || busy}
          fullWidth
        />
        {onCancel === undefined ? null : (
          <Button
            label={prefsText('cancel')}
            variant="ghost"
            fullWidth
            onPress={onCancel}
            disabled={busy}
          />
        )}
      </View>
      <Text style={styles.hint}>
        {mode === 'edit' ? prefsText('editHint') : prefsText('onboardingHint')}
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

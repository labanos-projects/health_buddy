import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getPicture } from '../workouts/pictures';
import { colors } from '../ui/theme';

/** The exercise's picture, or a plain icon while there is none. */
export function ExercisePicture({ slug, size }: { slug: string; size: number }) {
  const [pic, setPic] = useState<{ slug: string; uri: string | null } | null>(null);
  useEffect(() => {
    let gone = false;
    getPicture(slug).then((uri) => { if (!gone) setPic({ slug, uri }); });
    return () => { gone = true; };
  }, [slug]);
  const uri = pic?.slug === slug ? pic.uri : null;
  return (
    <View style={{ width: size, height: size, borderRadius: Math.min(14, size / 6), backgroundColor: '#fff', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="contain" accessible={false} />
        : <Ionicons name="barbell-outline" size={size * 0.35} color={colors.border} />}
    </View>
  );
}

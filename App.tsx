/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import {
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  FlatList,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  PermissionsAndroid,
  useColorScheme,
} from 'react-native';
import React, { useEffect, useState, useCallback } from 'react';
import ReceiveSharingIntent from 'react-native-receive-sharing-intent';
import RNFS from 'react-native-fs';
import AsyncStorage from '@react-native-async-storage/async-storage';
import uuid from 'react-native-uuid';
import FileViewer from 'react-native-file-viewer';
import querystring from 'querystring';

interface VideoItem {
  id: string;
  originalLink: string;
  fileName: string;
  localPath: string;
  status: 'downloading' | 'completed' | 'failed';
  progress: number; // 0 to 100
  timestamp: number;
}
const STORAGE_KEY = '@downloaded_reels';

function App() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const isDarkMode = useColorScheme() === 'dark';
  useEffect(() => {
    loadVideos();
  }, []);

  // Ask for storage permission on launch
  useEffect(() => {
    const requestStoragePermission = async () => {
      if (Platform.OS !== 'android') {
        return;
      }

      try {
        // For Android 13+ (API 33)
        if (Number(Platform.Version) >= 33) {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
            {
              title: 'Storage Permission Required',
              message: 'This app needs access to your storage to download and save videos.',
              buttonPositive: 'OK',
              buttonNegative: 'Cancel',
            },
          );
          if (granted === PermissionsAndroid.RESULTS.GRANTED) {
            console.log('DEBUG: Storage permission granted');
          } else {
            console.log('DEBUG: Storage permission denied');
            Alert.alert('Permission Denied', 'Please allow storage permission from settings to save videos.', [
              {text: 'Open Settings', onPress: () => Linking.openSettings()},
              {text: 'Cancel'},
            ]);
          }
        } else {
          // For Android 12 and below
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
            {
              title: 'Storage Permission Required',
              message: 'This app needs access to your storage to download and save videos.',
              buttonPositive: 'OK',
              buttonNegative: 'Cancel',
            },
          );
          if (granted === PermissionsAndroid.RESULTS.GRANTED) {
            console.log('DEBUG: Storage permission granted');
          } else {
            console.log('DEBUG: Storage permission denied');
            Alert.alert('Permission Denied', 'Please allow storage permission from settings to save videos.', [
              {text: 'Open Settings', onPress: () => Linking.openSettings()},
              {text: 'Cancel'},
            ]);
          }
        }
      } catch (err) {
        console.warn('Permission request error:', err);
      }
    };

    requestStoragePermission();
  }, []);

  useEffect(() => {
    const handler = (files: any[]) => {
      console.log('DEBUG: Share Intent received files:', files);
      if (files && files.length > 0) {
        const sharedContent = files[0];
        // Usually the link is in text or weblinkUrl
        const link = sharedContent.weblink || sharedContent.weblinkUrl;
        console.log('DEBUG: Extracted link:', link);
        if (link && (link.startsWith('http') || link.startsWith('www'))) {
          startDownloadProcess(link);
        } else {
          console.log('DEBUG: Link ignored (invalid format or empty)');
        }
      }
    };

    // When app is opened via share
    ReceiveSharingIntent.getReceivedFiles(
      handler,
      (error: any) => console.log('Share Error:', error),
      'ShareMedia',
    );

    return () => {
      ReceiveSharingIntent.clearReceivedFiles();
    };
  }, []);

  const loadVideos = async () => {
    console.log('DEBUG: Loading videos from storage...');
    try {
      const json = await AsyncStorage.getItem(STORAGE_KEY);
      if (json) {
        const loaded = JSON.parse(json);
        console.log(`DEBUG: Loaded ${loaded.length} videos`);
        setVideos(loaded);
      } else {
        console.log('DEBUG: No videos found in storage');
      }
    } catch (e) {
      console.error('Failed to load videos', e);
    }
  };

  const saveVideos = async (newVideos: VideoItem[]) => {
    setVideos(newVideos);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(newVideos));
  };
  const resolveFinalVideoUrl = async (sharedLink: string): Promise<string> => {
    console.log('DEBUG: Resolving final URL for:', sharedLink);

    // 1. Extract the shortcode from the URL
    const shortcodeMatch = sharedLink.match(/(?:reel|p)\/([A-Za-z0-9_-]+)/);
    if (!shortcodeMatch || !shortcodeMatch[1]) {
      throw new Error('Could not extract shortcode from URL. Invalid link format.');
    }
    const shortcode = shortcodeMatch[1];
    console.log('DEBUG: Extracted shortcode:', shortcode);

    // 2. Construct the API URL. This is a common unofficial endpoint.
    // Note: This endpoint is unofficial and may break at any time.

    try {
      // 3. Make the API call
      const response = await fetch("https://www.instagram.com/graphql/query", {
        credentials: "include",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 11; SAMSUNG SM-G973U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/14.2 Chrome/87.0.4280.141 Mobile Safari/537.36",
          Accept: "*/*",
          "Accept-Language": "en-US,en;q=0.5",
          "Content-Type": "application/x-www-form-urlencoded",
          "X-FB-Friendly-Name": "PolarisPostActionLoadPostQueryQuery",
          "X-BLOKS-VERSION-ID":
            "0d99de0d13662a50e0958bcb112dd651f70dea02e1859073ab25f8f2a477de96",
          "X-CSRFToken": "uy8OpI1kndx4oUHjlHaUfu",
          "X-IG-App-ID": "1217981644879628",
          "X-FB-LSD": "AVrqPT0gJDo",
          "X-ASBD-ID": "359341",
          "Sec-GPC": "1",
          "Sec-Fetch-Dest": "empty",
          "Sec-Fetch-Mode": "cors",
          "Sec-Fetch-Site": "same-origin",
          Pragma: "no-cache",
          "Cache-Control": "no-cache",
        },
        referrer: `https://www.instagram.com/p/${shortcode}/`,
        body: generateRequestBody(shortcode),
        method: "POST",
        mode: "cors",
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('DEBUG: API Error Response Text:', errorText);
        throw new Error(`API call failed with status: ${response.status}`);
      }
      
      const responseData = await response.json();
      
      console.log('DEBUG: generateRequestBody:', responseData.data);
      // 4. Extract the video URL from the response using the user-provided path
      const videoUrl = responseData?.data?.xdt_shortcode_media?.video_url;

      if (videoUrl) {
        console.log('DEBUG: Resolved URL from user-provided path:', videoUrl);
        return videoUrl;
      }

      // If the primary path fails, try a common fallback path
      const fallbackUrl = responseData?.graphql?.shortcode_media?.video_url;
      if (fallbackUrl) {
        console.log('DEBUG: Resolved URL from fallback path:', fallbackUrl);
        return fallbackUrl;
      }

      // If neither path works, log the response and throw an error.
      console.error('DEBUG: video_url not found in API response. Full response:', JSON.stringify(responseData, null, 2));
      throw new Error('Could not find video URL in the API response.');

    } catch (error) {
      console.error('DEBUG: Error in resolveFinalVideoUrl:', error);
      throw error; // Re-throw to be caught by startDownloadProcess
    }
  };

  const startDownloadProcess = async (sharedLink: string) => {
    console.log('DEBUG: Starting download process for:', sharedLink);
    const newId = uuid.v4() as string;
    const fileName = `reel_${newId}.mp4`;

    const folderPath =
      Platform.OS === 'android'
        ? `${RNFS.DownloadDirectoryPath}/reels`
        : `${RNFS.DocumentDirectoryPath}/reels`;

    await RNFS.mkdir(folderPath);
    const localPath = `${folderPath}/${fileName}`;
    console.log(`DEBUG: Generated ID: ${newId}, Path: ${localPath}`);

    // Create initial entry
    const newVideo: VideoItem = {
      id: newId,
      originalLink: sharedLink,
      fileName: fileName,
      localPath: localPath,
      status: 'downloading',
      progress: 0,
      timestamp: Date.now(),
    };

    // Add to top of list
    setVideos(prevVideos => [newVideo, ...prevVideos]); // Update UI immediately

    try {
      // 1. Get Final URL
      const finalUrl = await resolveFinalVideoUrl(sharedLink);

      // 2. Start Download
      console.log('DEBUG: Starting file download...');
      const downloadJob = RNFS.downloadFile({
        fromUrl: finalUrl,
        toFile: localPath,
        progress: res => {
          const percentage = Math.floor(
            (res.bytesWritten / res.contentLength) * 100,
          );
          console.log(`DEBUG: Download progress: ${percentage}%`);

          setVideos(currentVideos =>
            currentVideos.map(v =>
              v.id === newId ? { ...v, progress: percentage } : v,
            ),
          );
        },
        progressDivider: 5, // Update every 5%
      });

      const result = await downloadJob.promise;
      console.log('DEBUG: Download job finished with status:', result.statusCode);

      if (result.statusCode === 200) {
        // Success
        console.log('DEBUG: Download successful');
        setVideos(currentVideos => {
          const completedList = currentVideos.map(v =>
            v.id === newId
              ? { ...v, status: 'completed' as const, progress: 100 }
              : v,
          );
          AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(completedList));
          return completedList;
        });
      } else {
        throw new Error('Download failed status code: ' + result.statusCode);
      }
    } catch (error) {
      console.log('DEBUG: Error during download process:', error);
      Alert.alert('Error', 'Failed to download video');
      setVideos(currentVideos => {
        const failedList = currentVideos.map(v =>
          v.id === newId ? { ...v, status: 'failed' as const } : v,
        );
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(failedList));
        return failedList;
      });
    }
  };
  const renderItem = ({ item }: { item: VideoItem }) => (
    <View style={[styles.card, {backgroundColor: isDarkMode ? '#1E1E1E' : 'white'}]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.fileName, {color: isDarkMode ? '#FFFFFF' : '#333333'}]} numberOfLines={1}>
          {item.fileName}
        </Text>
        <Text style={[styles.date, {color: isDarkMode ? '#AAAAAA' : '#888888'}]}>
          {new Date(item.timestamp).toLocaleTimeString()}
        </Text>
      </View>

      <Text numberOfLines={1} style={{ color: isDarkMode ? '#AAAAAA' : '#999999', ...styles.link }}>
        {item.originalLink}
      </Text>

      {item.status === 'downloading' && (
        <View style={styles.progressContainer}>
          <Text style={[styles.progressText, {color: isDarkMode ? '#CCCCCC' : '#666666'}]}>Downloading: {item.progress}%</Text>
          <View style={[styles.progressBarBg, {backgroundColor: isDarkMode ? '#333333' : '#E0E0E0'}]}>
            <View
              style={[styles.progressBarFill, { width: `${item.progress}%` }]}
            />
          </View>
        </View>
      )}

      {item.status === 'completed' && (
        <Text
          style={[styles.completedText, {textDecorationLine: 'underline'}]}
          onPress={async () => {
            try {
              console.log('DEBUG: Checking file exists:', item.localPath);
              if (!(await RNFS.exists(item.localPath))) {
                Alert.alert('Error', 'File does not exist. It may have been deleted.');
                return;
              }

              // 1. Try to open directly, letting Android pick the default app.
              console.log('DEBUG: Attempting to open with FileViewer (default)...');
              await FileViewer.open(item.localPath);
            } catch (error) {
              // 2. If that fails, force the "Open With" dialog.
              console.log('DEBUG: FileViewer (default) failed, trying dialog...', error);
              try {
                await FileViewer.open(item.localPath, { showOpenWithDialog: true });
              } catch (error2) {
                // 3. If all attempts fail, try scanning and linking
                console.log('DEBUG: FileViewer (dialog) also failed.', error2);
                if (Platform.OS === 'android') {
                  try {
                    const scannedUri = await RNFS.scanFile(item.localPath);
                    console.log('DEBUG: Scanned URI:', scannedUri);
                    if (scannedUri && scannedUri.startsWith('content://')) {
                      await Linking.openURL(scannedUri);
                      return;
                    }
                  } catch (scanErr) {
                    console.log('DEBUG: Scan fallback failed:', scanErr);
                  }
                }
                Alert.alert(
                  'Unable to Open',
                  `No app on your device can open this video.\n\nIt is saved at:\n${item.localPath}`
                );
              }
            }
          }}>
          ✅ Downloaded to: {item.localPath}
        </Text>
      )}

      {item.status === 'failed' && (
        <Text style={styles.failedText}>❌ Download Failed</Text>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, {backgroundColor: isDarkMode ? '#121212' : '#F5F5F5'}]}>
      <FlatList
        data={videos}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <Text style={[styles.emptyText, {color: isDarkMode ? '#AAAAAA' : '#999999'}]}>
            Share a link from another app to start downloading!
          </Text>
        }
      />
    </SafeAreaView>
  );
}
function generateRequestBody(shortcode: string): any {
  return querystring.stringify({
    av: "0",
    __d: "www",
    __user: "0",
    __a: "1",
    __req: "b",
    __hs: "20183.HYP:instagram_web_pkg.2.1...0",
    dpr: "3",
    __ccg: "GOOD",
    __rev: "1021613311",
    __s: "hm5eih:ztapmw:x0losd",
    __hsi: "7489787314313612244",
    __dyn:
      "7xeUjG1mxu1syUbFp41twpUnwgU7SbzEdF8aUco2qwJw5ux609vCwjE1EE2Cw8G11wBz81s8hwGxu786a3a1YwBgao6C0Mo2swtUd8-U2zxe2GewGw9a361qw8Xxm16wa-0oa2-azo7u3C2u2J0bS1LwTwKG1pg2fwxyo6O1FwlA3a3zhA6bwIxe6V8aUuwm8jwhU3cyVrDyo",
    __csr:
      "goMJ6MT9Z48KVkIBBvRfqKOkinBtG-FfLaRgG-lZ9Qji9XGexh7VozjHRKq5J6KVqjQdGl2pAFmvK5GWGXyk8h9GA-m6V5yF4UWagnJzazAbZ5osXuFkVeGCHG8GF4l5yp9oOezpo88PAlZ1Pxa5bxGQ7o9VrFbg-8wwxp1G2acxacGVQ00jyoE0ijonyXwfwEnwWwkA2m0dLw3tE1I80hCg8UeU4Ohox0clAhAtsM0iCA9wap4DwhS1fxW0fLhpRB51m13xC3e0h2t2H801HQw1bu02j-",
    __comet_req: "7",
    lsd: "AVrqPT0gJDo",
    jazoest: "2946",
    __spin_r: "1021613311",
    __spin_b: "trunk",
    __spin_t: "1743852001",
    __crn: "comet.igweb.PolarisPostRoute",
    fb_api_caller_class: "RelayModern",
    fb_api_req_friendly_name: "PolarisPostActionLoadPostQueryQuery",
    variables: JSON.stringify({
      shortcode: shortcode,
      fetch_tagged_user_count: null,
      hoisted_comment_id: null,
      hoisted_reply_id: null,
    }),
    server_timestamps: true,
    doc_id: "8845758582119845",
  });
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    paddingTop: 40,
  },
  header: {
    padding: 20,
    backgroundColor: '#6200EE',
    elevation: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
  },
  listContent: {
    padding: 16,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  fileName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    flex: 1,
    marginRight: 10,
  },
  date: {
    fontSize: 12,
    color: '#888',
  },
  link: {
    fontSize: 12,
    marginBottom: 12,
  },
  progressContainer: {
    marginTop: 8,
  },
  progressText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  progressBarBg: {
    height: 8,
    backgroundColor: '#E0E0E0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#6200EE',
  },
  completedText: {
    color: 'green',
    fontWeight: '500',
    marginTop: 8,
  },
  failedText: {
    color: 'red',
    fontWeight: '500',
    marginTop: 8,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 50,
    color: '#999',
    fontSize: 16,
  },
});

export default App;

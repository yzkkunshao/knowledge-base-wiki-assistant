import React, { useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { message } from 'antd';
import { errorAtom } from '../atoms/error';

export default function ErrorToast() {
  const error = useAtomValue(errorAtom);

  useEffect(() => {
    if (error) {
      message.error(error.message, 5);
    }
  }, [error]);

  return null;
}
